"""Main pipeline: collect -> prefilter -> AI extraction -> validate -> dedupe -> send for review.
Run:  python -m backend.pipeline            (live)
      python -m backend.pipeline --dry-run  (no sending, prints a summary)
"""
import argparse
import logging
import sys
import time
from datetime import datetime, timezone

from backend import config
from backend.collectors.rss_collector import collect
from backend.collectors.source_registry import load_sources
from backend.database.ingest_client import IngestClient
from backend.intelligence.deduplicator import match_known, merge_records
from backend.intelligence.extractor import ExtractionFailed, Extractor, QuotaExhausted
from backend.intelligence.rules import passes_prefilter
from backend.intelligence.triage import triage
from backend.intelligence.validator import should_queue, validate

log = logging.getLogger("pipeline")
CAPITAL = {"pe_investment", "vc_funding", "ipo", "follow_on_offer", "preferential_allotment", "qip"}
MARKET = {"ipo", "follow_on_offer", "preferential_allotment", "qip"}
LABELS = {"acquisition": "acquisition", "minority_stake": "minority stake", "divestment": "divestment", "merger": "merger",
          "pe_investment": "PE investment", "vc_funding": "VC funding", "ipo": "IPO", "follow_on_offer": "follow-on offer",
          "preferential_allotment": "preferential allotment", "qip": "QIP", "joint_venture": "joint venture",
          "licensing": "licensing deal", "strategic_partnership": "strategic partnership", "other": "transaction"}


def build_transaction(ex, article: dict, warnings: list[str]) -> dict:
    t = ex.transaction_type
    acq_role = "investor" if t in CAPITAL else "acquirer"
    tgt_role = "issuer" if t in MARKET else "target"
    acq_type = "pe_fund" if t == "pe_investment" else "vc_fund" if t == "vc_funding" else "company"
    parties = ([{"name": n, "role": acq_role, "entity_type": acq_type} for n in ex.acquirers]
               + [{"name": n, "role": tgt_role, "entity_type": "company"} for n in ex.targets]
               + [{"name": n, "role": "seller", "entity_type": "company"} for n in ex.sellers])
    announced = ex.announcement_date
    inferred = not announced
    if not announced and article.get("publication_date"):
        warnings = warnings + ["announcement date not stated: article publication date used instead, please verify"]
    tgt = ' & '.join(ex.targets) or 'Undisclosed target'
    if t in MARKET and not ex.acquirers:   # IPOs and QIPs usually have no single buyer
        title = f"{tgt}: {LABELS.get(t, 'transaction')}"
    else:
        title = f"{' & '.join(ex.acquirers) or 'Undisclosed party'} / {tgt}: {LABELS.get(t, 'transaction')}"
    return {
        "transaction_title": title[:300], "transaction_type": t, "announcement_date": ex.announcement_date or article.get("publication_date"),
        "agreement_date": ex.agreement_date, "completion_date": ex.completion_date, "transaction_status": ex.transaction_status,
        "primary_sector": ex.sector, "sub_sector": ex.sub_sector, "transaction_value": ex.transaction_value,
        "original_currency": ex.currency, "value_unit": ex.value_unit, "value_basis": ex.value_basis,
        "stake_percentage": ex.stake_percentage, "investment_amount": ex.investment_amount,
        "strategic_rationale": ex.strategic_rationale, "transaction_summary": ex.transaction_summary,
        "confidence_score": ex.confidence_score, "parties": parties, "acquirers": ex.acquirers, "targets": ex.targets,
        "source_urls": [article["canonical_url"]], "warnings": warnings, "data_origin": "pipeline",
        "date_inferred": inferred, "value_conflict": False,
    }


def run(dry_run: bool = False, extractor: Extractor | None = None, client: IngestClient | None = None,
        articles_in: list[dict] | None = None) -> dict:
    stats = dict(collected=0, new=0, prefiltered=0, triaged_out=0, ai_calls=0, skipped_deleted=0, transactions=0, queued_for_quota=0, failed=0)
    state = {"known_urls": [], "pending": [], "ai_calls_today": 0, "recent_transactions": []}
    if not dry_run:
        client = client or IngestClient()
        state = client.get_state()
    known = set(state["known_urls"])

    if articles_in is None:
        articles_in = []
        sources = load_sources(only_verified=True)
        if not sources:
            log.error("No verified sources. Run verify_sources and set verified=true in data/sources.json.")
        for s in sources:
            got = collect(s)
            log.info("%s: %s articles", s.name, len(got))
            articles_in += got
    stats["collected"] = len(articles_in)

    queue: dict[str, dict] = {}
    for a in state["pending"] + articles_in:
        if a["canonical_url"] not in known and a["canonical_url"] not in queue:
            queue[a["canonical_url"]] = a
    stats["new"] = len(queue)

    to_send_articles: list[dict] = []
    candidates: list[dict] = []
    for a in queue.values():
        ok, reason = passes_prefilter(a["headline"], a.get("permitted_text_excerpt", ""), a.get("source_kind", "news"))
        if ok:
            candidates.append(a)
        else:
            stats["prefiltered"] += 1
            to_send_articles.append({**a, "processing_status": "rejected", "processing_error": f"prefilter:{reason}"})

    budget = max(0, min(config.MAX_AI_CALLS_PER_RUN, config.MAX_AI_CALLS_PER_DAY - state["ai_calls_today"]))
    extractor = extractor or Extractor()
    quota_hit = False
    # Screen general-news headlines in one cheap batch call. Filings are already narrow and skip this.
    # If triage fails, everything is extracted instead: triage can save quota but never lose a deal.
    screen = [a for a in candidates if a.get("triage", True) and a.get("source_kind", "news") == "news"]
    if len(screen) >= config.TRIAGE_MIN_CANDIDATES and budget > 0:
        try:
            kept, dropped, calls = triage(screen, extractor.call_fn)
            stats["ai_calls"] += calls
            budget = max(0, budget - calls)
            gone = {id(a) for a in dropped}
            for a in dropped:
                stats["triaged_out"] += 1
                to_send_articles.append({**a, "processing_status": "rejected", "processing_error": "triage:not_a_deal"})
            candidates = [a for a in candidates if id(a) not in gone]
        except QuotaExhausted:
            quota_hit = True
        except ExtractionFailed as e:
            log.warning("triage failed, extracting directly: %s", e)
    tx_records: list[dict] = []
    consecutive_failures = 0
    for a in candidates:
        # after 3 failures in a row the AI service is probably unreachable: stop and queue the rest
        if quota_hit or consecutive_failures >= 3 or stats["ai_calls"] >= budget:
            stats["queued_for_quota"] += 1
            to_send_articles.append({**a, "processing_status": "quota_wait"})
            continue
        started = time.time()
        try:
            stats["ai_calls"] += 1
            ex, model = extractor.extract(a)
        except QuotaExhausted:
            quota_hit = True
            stats["queued_for_quota"] += 1
            to_send_articles.append({**a, "processing_status": "quota_wait"})
            continue
        except ExtractionFailed as e:
            consecutive_failures += 1
            log.warning("extraction failed: %s", e)
            stats["failed"] += 1
            to_send_articles.append({**a, "processing_status": "failed", "processing_error": str(e)[:300]})
            continue
        consecutive_failures = 0
        ex, warnings = validate(ex, a)
        base = {**a, "model_used": model, "extraction_confidence": ex.confidence_score,
                "healthcare_relevance": 1.0 if ex.is_healthcare_related else 0.0,
                "transaction_relevance": 1.0 if ex.is_transaction else 0.0}
        if should_queue(ex):
            tx_records.append(build_transaction(ex, a, warnings))
            to_send_articles.append({**base, "processing_status": "processed"})
        else:
            to_send_articles.append({**base, "processing_status": "rejected",
                                     "processing_error": "not a qualifying Indian healthcare transaction or low confidence"})
        if config.AI_CALL_GAP_SECONDS and extractor.call_fn.__name__ == "_gemini":
            time.sleep(max(0, config.AI_CALL_GAP_SECONDS - (time.time() - started)))

    merged = merge_records(tx_records)
    merged, stats["skipped_deleted"] = match_known(merged, state.get("recent_transactions", []))
    stats["transactions"] = len(merged)
    log.info("stats: %s", stats)

    if dry_run:
        for m in merged:
            print(m["transaction_title"], "|", m["transaction_value"], m["original_currency"], m["value_unit"], "|", m["warnings"])
        return stats

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    st = {f"ai_calls_{today}": state["ai_calls_today"] + stats["ai_calls"]}
    if quota_hit:
        st["last_quota_failure"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for i in range(0, max(len(to_send_articles), 1), 150):
        client.send(to_send_articles[i:i + 150], [])
    for i in range(0, len(merged), 40):
        client.send([], merged[i:i + 40])
    st["last_successful_run"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    client.send([], [], st)
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    try:
        print(run(dry_run=args.dry_run))
    except Exception as e:  # make the failure visible in GitHub Actions
        log.error("pipeline failed: %s", e)
        sys.exit(1)
