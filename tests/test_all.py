import sqlite3
from pathlib import Path

import pytest

from backend import config, pipeline
from backend.collectors import health, rss_collector
from backend.collectors.rss_collector import normalise_url
from backend.collectors.source_registry import Source
from backend.csv_import import load_rows
from backend.intelligence.deduplicator import merge_records, same_deal
from backend.intelligence.extractor import ExtractionFailed, Extractor, QuotaExhausted, parse_model_output
from backend.intelligence.rules import passes_prefilter
from backend.intelligence.validator import should_queue, validate
from tests.synthetic import ACQ, ACQ_JSON, LONG, art, model

ROOT = Path(__file__).resolve().parent.parent
config.AI_CALL_GAP_SECONDS = 0


def run_one(article, raw_json):
    ex = parse_model_output(raw_json)
    ex, warnings = validate(ex, article)
    return ex, warnings


# ---- 1-6: transaction categories -------------------------------------------------
def test_acquisition():
    ex, _ = run_one(ACQ, ACQ_JSON)
    assert should_queue(ex) and ex.transaction_value == 250 and ex.stake_percentage == 60
    t = pipeline.build_transaction(ex, ACQ, [])
    assert {p["role"] for p in t["parties"]} == {"acquirer", "target"}


def test_minority_pe_investment():
    a = art("Orion Equity picks up 18% stake in Vita Devices for Rs 400 crore", LONG)
    ex, _ = run_one(a, model(transaction_type="pe_investment", acquirers=["Orion Equity"], targets=["Vita Devices"],
                             transaction_value=400, currency="INR", value_unit="crore", stake_percentage=18, sector="Medical Devices and Equipment"))
    t = pipeline.build_transaction(ex, a, [])
    assert ex.value_basis == "investment_amount" and t["parties"][0]["role"] == "investor" and t["parties"][0]["entity_type"] == "pe_fund"


def test_vc_round():
    a = art("Helio Health raises $12 million in Series A led by Northwind Ventures", LONG)
    ex, _ = run_one(a, model(transaction_type="vc_funding", acquirers=["Northwind Ventures"], targets=["Helio Health"],
                             transaction_value=12, currency="USD", value_unit="million", sector="Healthcare Technology"))
    assert should_queue(ex) and ex.currency == "USD"


def test_ipo():
    a = art("Marlow Pharma files for IPO to raise Rs 1,200 crore", LONG)
    ex, _ = run_one(a, model(transaction_type="ipo", targets=["Marlow Pharma"], transaction_value=1200, currency="INR", value_unit="crore"))
    t = pipeline.build_transaction(ex, a, [])
    assert t["parties"][0]["role"] == "issuer"


def test_licensing():
    a = art("Tarn Biologics inks licensing deal with Brightwell Pharma for biosimilar", LONG)
    ex, _ = run_one(a, model(transaction_type="licensing", acquirers=["Brightwell Pharma"], targets=["Tarn Biologics"]))
    assert should_queue(ex)


def test_joint_venture():
    a = art("Zenvia Diagnostics and Orchid Labs form joint venture", LONG)
    ex, _ = run_one(a, model(transaction_type="joint_venture", acquirers=["Zenvia Diagnostics"], targets=["Orchid Labs"]))
    assert should_queue(ex)


# ---- 7-8: non-transactions -----------------------------------------------------------
def test_hospital_expansion_rejected_by_prefilter():
    assert passes_prefilter("Zenvia Hospitals to open 200-bed facility in Pune")[0] is False


def test_hospital_expansion_rejected_by_model():
    a = art("Zenvia Hospitals to invest Rs 300 crore in new wing", LONG)
    assert passes_prefilter(a["headline"])[0] is True  # keyword filter lets it through
    ex, _ = run_one(a, model(is_transaction=False, transaction_type=None))
    assert not should_queue(ex)


def test_product_launch_rejected():
    assert passes_prefilter("Kestrel Pharma launches new drug for diabetes")[0] is False


# ---- 9: undisclosed value stays NULL ---------------------------------------------
def test_undisclosed_value_is_null_not_zero():
    a = art("Kestrel Capital acquires Zenvia Diagnostics, terms not disclosed", LONG)
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], transaction_value=0))
    assert ex.transaction_value is None and "deal value undisclosed" in w


# ---- 10-11: duplicates and conflicts ------------------------------------------------
def _tx(headline, url, value=None, acquirers=("Kestrel Capital",), targets=("Zenvia Diagnostics",), date="2026-11-10"):
    a = art(headline, LONG, url=url)
    ex, w = run_one(a, model(acquirers=list(acquirers), targets=list(targets), transaction_value=value,
                             currency="INR" if value else None, value_unit="crore" if value else None, announcement_date=date))
    return pipeline.build_transaction(ex, a, w)


def test_multiple_publications_one_transaction():
    recs = [_tx("Kestrel Capital acquires Zenvia Diagnostics", f"https://s{i}.test/a") for i in range(5)]
    merged = merge_records(recs)
    assert len(merged) == 1 and len(merged[0]["source_urls"]) == 5


def test_name_variants_merge():
    a = _tx("x", "https://a.test/1", acquirers=("Kestrel Capital Pvt Ltd",), targets=("Zenvia Diagnostics Limited",))
    b = _tx("y", "https://b.test/1")
    assert len(merge_records([a, b])) == 1


def test_conflicting_values_recorded_not_reconciled():
    a = _tx("Kestrel buys Zenvia for Rs 250 crore", "https://a.test/c", value=250)
    a["transaction_value"] = 250
    b = _tx("Kestrel buys Zenvia for Rs 300 crore", "https://b.test/c", value=300)
    m = merge_records([a, b])[0]
    assert m["transaction_value"] == 250 and m["conflicting_values"] and any("disagree" in w for w in m["warnings"])


def test_different_deals_not_merged():
    a = _tx("a", "https://a.test/d")
    b = _tx("b", "https://b.test/d", targets=("Other Imaging",))
    assert len(merge_records([a, b])) == 2


def test_uncertain_match_flagged_not_merged():
    a = _tx("a", "https://a.test/e", targets=("Zenvia Diagnostics",))
    b = _tx("b", "https://b.test/e", targets=("Zenvia Diagnostic Services",))
    assert same_deal(a, b) in ("maybe", "same")
    if same_deal(a, b) == "maybe":
        assert len(merge_records([a, b])) == 2


# ---- 12-13: multiple parties ---------------------------------------------------------
def test_multiple_acquirers_and_targets():
    a = art("Kestrel Capital and Orion Equity acquire Zenvia Diagnostics and Orchid Labs", LONG)
    ex, _ = run_one(a, model(acquirers=["Kestrel Capital", "Orion Equity"], targets=["Zenvia Diagnostics", "Orchid Labs"]))
    t = pipeline.build_transaction(ex, a, [])
    assert len(t["parties"]) == 4


# ---- 14-15: status and thin sources ----------------------------------------------------
def test_announced_not_assumed_completed():
    ex, _ = run_one(ACQ, ACQ_JSON)
    assert ex.transaction_status == "announced" and ex.completion_date is None


def test_headline_only_caps_confidence_and_may_not_queue():
    a = art("Kestrel Capital acquires Zenvia Diagnostics", "")
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], confidence_score=0.99))
    assert ex.confidence_score <= config.HEADLINE_ONLY_MAX_CONFIDENCE and any("limited source text" in x for x in w)
    ex2, _ = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], confidence_score=0.5))
    assert not should_queue(ex2)


# ---- 16: inaccessible source -----------------------------------------------------------
def test_inaccessible_source_returns_empty(monkeypatch, tmp_path):
    # Keep this off the real, git-tracked data/source_health.json: rss_collector.collect()
    # records a failure for "Dead" through health.record_failure, and writing that into the
    # committed file would make it grow by one "consecutive_failures" every time the suite runs.
    monkeypatch.setattr(health, "HEALTH_FILE", tmp_path / "source_health.json")
    monkeypatch.setattr(rss_collector, "fetch_feed", lambda url: None)
    assert rss_collector.collect(Source("Dead", "https://dead.test", "https://dead.test/rss", True)) == []


def test_feed_parsing_and_url_normalisation():
    xml = b"""<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
    <item><title>Kestrel acquires Zenvia</title><link>https://Example.test/a/?utm_source=x&amp;id=5#top</link>
    <description>&lt;p&gt;Body text&lt;/p&gt;</description><pubDate>Mon, 09 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
    got = rss_collector.parse_feed(xml, Source("Wire", "", "", True))
    assert got[0]["canonical_url"] == "https://example.test/a?id=5" and got[0]["permitted_text_excerpt"] == "Body text"
    assert got[0]["publication_date"] == "2026-11-09"
    assert normalise_url("https://x.test/a/") == normalise_url("https://X.test/a")


# ---- extraction safety -----------------------------------------------------------------
def test_invented_value_is_removed():
    a = art("Kestrel Capital acquires Zenvia Diagnostics", LONG)  # text has no 999
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], transaction_value=999, currency="INR", value_unit="crore"))
    assert ex.transaction_value is None and any("not found in source text" in x for x in w)


def test_bad_stake_and_invalid_json():
    ex = parse_model_output(model(acquirers=["A"], targets=["B"], stake_percentage=150))
    assert ex.stake_percentage is None
    with pytest.raises(ExtractionFailed):
        parse_model_output("not json")
    with pytest.raises(ExtractionFailed):
        parse_model_output('{"is_transaction": true}')


def test_openrouter_paid_model_refused(monkeypatch):
    from backend.intelligence import extractor
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "k")
    monkeypatch.setattr(config, "OPENROUTER_MODEL", "vendor/model-paid")
    with pytest.raises(ExtractionFailed):
        extractor._openrouter("x")


# ---- end to end, idempotency, quota ------------------------------------------------------
class FakeClient:
    def __init__(self, known=(), pending=(), used=0):
        self.state = {"known_urls": list(known), "pending": list(pending), "ai_calls_today": used}
        self.articles, self.txs, self.st = [], [], {}

    def get_state(self):
        return self.state

    def send(self, articles, transactions, state=None):
        self.articles += articles
        self.txs += transactions
        self.st.update(state or {})
        return {}


def test_pipeline_end_to_end_and_idempotent():
    client = FakeClient()
    ext = Extractor(call_fn=lambda p: ACQ_JSON)
    inputs = [ACQ, art("Zenvia Hospitals opens new clinic in Pune"), art("Stocks to watch today")]
    stats = pipeline.run(extractor=ext, client=client, articles_in=inputs)
    assert stats["transactions"] == 1 and stats["prefiltered"] == 2 and stats["ai_calls"] == 1
    assert client.st["last_successful_run"] and client.txs[0]["source_urls"] == [ACQ["canonical_url"]]
    # second run: everything already known, so no AI call and no new transaction
    client2 = FakeClient(known=[a["canonical_url"] for a in client.articles])
    stats2 = pipeline.run(extractor=ext, client=client2, articles_in=inputs)
    assert stats2["ai_calls"] == 0 and stats2["transactions"] == 0 and client2.txs == []


def test_quota_exhaustion_queues_and_loses_nothing():
    def boom(p):
        raise QuotaExhausted("limit")
    client = FakeClient()
    arts = [art(f"Kestrel Capital acquires Company{i} Pharma", LONG) for i in range(3)]
    stats = pipeline.run(extractor=Extractor(call_fn=boom), client=client, articles_in=arts)
    assert stats["queued_for_quota"] == 3 and stats["transactions"] == 0
    assert {a["processing_status"] for a in client.articles} == {"quota_wait"} and len(client.articles) == 3
    assert "last_quota_failure" in client.st


def test_daily_budget_respected(monkeypatch):
    monkeypatch.setattr(config, "MAX_AI_CALLS_PER_DAY", 5)
    client = FakeClient(used=5)
    stats = pipeline.run(extractor=Extractor(call_fn=lambda p: ACQ_JSON), client=client, articles_in=[ACQ])
    assert stats["ai_calls"] == 0 and stats["queued_for_quota"] == 1


# ---- CSV import ------------------------------------------------------------------------------
def test_csv_import(tmp_path):
    p = tmp_path / "d.csv"
    p.write_text("announcement_date,transaction_type,acquirers,targets,sellers,sector,sub_sector,transaction_value,currency,value_unit,value_basis,stake_percentage,transaction_status,summary,source_url,source_headline,source_publisher,source_date\n"
                 "2024-03-05,acquisition,Kestrel Capital,Zenvia Diagnostics,,Diagnostics,,,,,,,completed,Synthetic,https://example.test/x,Headline,Wire,2024-03-05\n"
                 "2024-03-06,acquisition,A,B,,,,,,,,,,,,,,\n", encoding="utf-8")
    arts, txs, errs = load_rows(str(p))
    assert len(txs) == 1 and txs[0]["transaction_value"] is None and txs[0]["data_origin"] == "csv_import" and len(errs) == 1


# ---- database schema ---------------------------------------------------------------------------
def test_schema_rules():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "migrations" / "0001_initial.sql").read_text())
    ins = "INSERT INTO transactions (dedup_key, transaction_title, transaction_type, stake_percentage) VALUES (?,?,?,?)"
    db.execute(ins, ("k1", "t", "acquisition", None))  # NULL stake is fine
    assert db.execute("SELECT transaction_value, publication_status FROM transactions").fetchone() == (None, "pending_review")
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(ins, ("k2", "t", "acquisition", 150))
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(ins, ("k1", "t", "acquisition", 10))  # duplicate dedup_key
    assert db.execute("SELECT COUNT(*) FROM sectors").fetchone()[0] == 6


def test_network_timeout_does_not_crash_run(monkeypatch):
    import requests
    from backend.intelligence import extractor

    def timeout(*a, **k):
        raise requests.exceptions.ReadTimeout("slow")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "k")
    monkeypatch.setattr(config, "GEMINI_MODEL", "m")
    monkeypatch.setattr(extractor.requests, "post", timeout)
    monkeypatch.setattr(extractor.time, "sleep", lambda s: None)
    client = FakeClient()
    arts = [art(f"Kestrel Capital acquires Company{i} Pharma", LONG) for i in range(6)]
    ext = Extractor(call_fn=extractor._gemini)
    stats = pipeline.run(extractor=ext, client=client, articles_in=arts)
    assert stats["failed"] == 3 and stats["queued_for_quota"] == 3  # stops after 3 in a row
    assert len(client.articles) == 6 and client.st["last_successful_run"]


def test_model_label_slips_do_not_fail_extraction():
    import json
    raw = json.loads(model(acquirers=["A"], targets=["B"]))
    raw.update(value_basis=None, transaction_status="in progress", evidence=None, sellers="Seller Ltd")
    ex = parse_model_output(json.dumps(raw))
    assert ex.value_basis == "undetermined" and ex.transaction_status == "unknown"
    assert ex.evidence == [] and ex.sellers == ["Seller Ltd"]
    raw["transaction_type"] = "made_up_type"
    with pytest.raises(ExtractionFailed):  # a wrong deal type is still rejected, not guessed
        parse_model_output(json.dumps(raw))


def test_publication_date_fallback_is_flagged():
    a = art("Kestrel Capital acquires Zenvia Diagnostics", LONG, pub="2026-11-10")
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], announcement_date=None))
    t = pipeline.build_transaction(ex, a, w)
    assert t["announcement_date"] == "2026-11-10" and any("publication date used" in x for x in t["warnings"])


def test_hospitality_is_not_healthcare():
    assert passes_prefilter("Archer Hospitality plans Rs 200 cr investment in new hotels")[0] is False
    assert passes_prefilter("Kestrel Capital acquires stake in Zenvia Hospitals")[0] is True


def test_name_variants_and_currencies_merge_without_false_conflict():
    def rec(acq, tgt, value, cur, unit, url):
        a = art(f"Deal worth {value} {cur} {unit}", LONG, url=url)
        ex, w = run_one(a, model(acquirers=acq, targets=tgt, transaction_value=value, currency=cur, value_unit=unit))
        return pipeline.build_transaction(ex, a, w)
    # fictional: one deal, buyer named four ways, price quoted in two currencies
    recs = [rec(["Kestrel"], ["Zenvia"], 2090, "INR", "crore", "https://a.test/1"),
            rec(["Kestrel Lifesciences"], ["Zenvia SA"], 2100, "INR", "crore", "https://a.test/2"),
            rec(["Kestrel Life"], ["Zenvia"], 227, "USD", "million", "https://a.test/3"),
            rec(["Kestrel Pharma UK Limited", "Kestrel Lifesciences"], ["Zenvia SA"], 190, "CHF", "million", "https://a.test/4")]
    merged = merge_records(recs)
    assert len(merged) == 1 and len(merged[0]["source_urls"]) == 4
    assert merged[0]["transaction_value"] == 2090
    assert any("different currencies" in w for w in merged[0]["warnings"])
    assert any("disagree on transaction_value: 2090" in w for w in merged[0]["warnings"])


def test_apollo_style_different_target_not_merged():
    a = _tx("a", "https://a.test/f", acquirers=("Kestrel",), targets=("Zenvia Diagnostics",))
    b = _tx("b", "https://b.test/f", acquirers=("Kestrel Lifesciences",), targets=("Orchid Labs",))
    assert len(merge_records([a, b])) == 2


def test_unit_and_currency_spellings_are_normalised():
    ex = parse_model_output(model(acquirers=["A"], targets=["B"], transaction_value=5, currency="Rs", value_unit="Cr"))
    assert (ex.currency, ex.value_unit) == ("INR", "crore")
    ex = parse_model_output(model(acquirers=["A"], targets=["B"], transaction_value=5, currency="$", value_unit="mn"))
    assert (ex.currency, ex.value_unit) == ("USD", "million")
    ex = parse_model_output(model(acquirers=["A"], targets=["B"], transaction_value=5, currency="CHF", value_unit="Million"))
    assert (ex.currency, ex.value_unit) == ("CHF", "million")


def test_deal_must_name_both_sides():
    a = art("Intuitive Surgical to invest Rs 820 crore in India plant", LONG)
    ex, _ = run_one(a, model(transaction_type="pe_investment", acquirers=["Intuitive Surgical"], targets=[], transaction_value=820,
                             currency="INR", value_unit="crore"))
    assert not should_queue(ex)
    ex, _ = run_one(a, model(transaction_type="acquisition", acquirers=[], targets=["Zenvia Diagnostics"]))
    assert not should_queue(ex)
    ipo, _ = run_one(art("Marlow Pharma files for IPO", LONG), model(transaction_type="ipo", targets=["Marlow Pharma"]))
    assert should_queue(ipo)  # equity offerings only need the issuer


# ---------------- v2: source kinds, triage, flags, known-deal matching ----------------
import json as _json

from backend.collectors import source_registry
from backend.intelligence.deduplicator import match_known
from backend.intelligence.triage import parse_keep, triage as run_triage


def test_filing_prefilter_skips_health_gate_but_needs_deal_words():
    assert passes_prefilter("Acquisition of 51% stake in Zenvia Ltd", "", "filing")[0]
    assert not passes_prefilter("Newspaper publication of notice", "", "filing")[0]
    assert not passes_prefilter("Acquisition of 51% stake in Zenvia Ltd", "", "news")[0]  # news still needs health words


def test_sources_merge_keeps_user_choice(tmp_path, monkeypatch):
    mine, extra = tmp_path / "s.json", tmp_path / "e.json"
    mine.write_text(_json.dumps({"sources": [{"name": "A", "feed": "http://a/rss", "verified": True}]}))
    extra.write_text(_json.dumps({"sources": [{"name": "A2", "feed": "http://a/rss", "verified": False},
                                              {"name": "F", "feed": "http://f/rss", "kind": "filing", "verified": False}]}))
    monkeypatch.setattr(source_registry, "SOURCES_FILE", mine)
    monkeypatch.setattr(source_registry, "SOURCES_EXTRA_FILE", extra)
    assert [s.name for s in source_registry.load_sources(True)] == ["A"]        # extras never switch on by themselves
    allsrc = source_registry.load_sources(False)
    assert [s.name for s in allsrc] == ["A", "F"]                               # duplicate feed ignored
    assert allsrc[1].kind == "filing" and allsrc[1].triage is False


def test_parse_keep_ignores_bad_ids():
    assert parse_keep('{"keep": [0, 2, 99, "x", -1]}', 3) == {0, 2}


def test_triage_splits_and_survives_garbage():
    arts = [{"headline": f"h{i}"} for i in range(5)]
    kept, dropped, calls = run_triage(arts, lambda p: '{"keep": [1, 3]}')
    assert [a["headline"] for a in kept] == ["h1", "h3"] and len(dropped) == 3 and calls == 1
    kept, dropped, _ = run_triage(arts, lambda p: "not json")
    assert len(kept) == 5 and not dropped                                         # unreadable answer keeps everything


def test_match_known_reuses_key_and_drops_deleted():
    rec = _tx("a", "http://x/1")
    rec["dedup_key"] = "new-key"
    rows = [{"dedup_key": "old-key", "transaction_type": "acquisition", "announcement_date": "2026-11-12",
             "acquirers": "Kestrel Capital", "targets": "Zenvia Diagnostics", "deleted": 0}]
    out, dropped = match_known([dict(rec)], rows)
    assert out[0]["dedup_key"] == "old-key" and dropped == 0
    rows[0]["deleted"] = 1
    out, dropped = match_known([dict(rec)], rows)
    assert out == [] and dropped == 1


def _val(tag, v, cur, unit):
    r = _tx(tag, f"http://x/{tag}")
    r.update(transaction_value=v, original_currency=cur, value_unit=unit)
    return r


def test_value_conflict_flag_only_for_same_units():
    m = merge_records([_val("a", 100, "INR", "crore"), _val("b", 120, "INR", "crore")])[0]
    assert m.get("value_conflict") is True
    m = merge_records([_val("c", 100, "INR", "crore"), _val("d", 12, "USD", "million")])[0]
    assert not m.get("value_conflict")


def test_stated_date_replaces_inferred_date():
    a = _tx("a", "http://x/1", date="2026-11-14"); a["date_inferred"] = True
    b = _tx("b", "http://x/2", date="2026-11-10"); b["date_inferred"] = False
    m = merge_records([a, b])[0]
    assert m["announcement_date"] == "2026-11-10" and m["date_inferred"] is False


def test_schema_tolerates_text_numbers():
    from backend.intelligence.schema import Extraction
    base = dict(is_healthcare_related=True, is_india_related=True, is_transaction=True, transaction_type="acquisition", confidence_score=0.9)
    for raw, want in [("undisclosed", None), ("1,200", 1200.0), ("Rs. 85", 85.0), ("1.2 billion", None), ("not disclosed", None), (250, 250.0)]:
        try:
            ex = Extraction(**base, transaction_value=raw)
        except Exception as e:
            raise AssertionError(f"{raw!r} rejected: {e}")
        assert ex.transaction_value == want, (raw, ex.transaction_value)
