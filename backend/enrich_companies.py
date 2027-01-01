"""Writes a short, factual company overview for companies that have a published deal but no profile blurb yet.

Unlike the main pipeline, this is allowed to use Gemini's Google Search grounding tool: the overview is about the
company itself (what it does, where it's based), not a transaction, so there is no source article to extract from.
Grounding keeps it from inventing one. If grounded search finds nothing usable, no description is written for that
company rather than guessing -- same "never fabricate" rule as the rest of this project.

Run:  python -m backend.enrich_companies            (live)
      python -m backend.enrich_companies --dry-run  (prints what it would write, writes nothing)
"""
import argparse
import logging
import os
import sys
import time

import requests

from backend import config
from backend.database.ingest_client import IngestClient

log = logging.getLogger("enrich_companies")

ENRICH_MAX_PER_RUN = int(os.getenv("ENRICH_MAX_PER_RUN", "12"))
NO_OVERVIEW = "NO_OVERVIEW"

# Deliberately its own key, separate from the main pipeline's GEMINI_API_KEY: the main pipeline runs
# hourly and can burn through a shared free-tier daily quota well before this job gets a turn. Falls
# back to the shared key only if no dedicated one is configured, so this still works before that's set up.
ENRICH_GEMINI_API_KEY = os.getenv("ENRICH_GEMINI_API_KEY") or config.GEMINI_API_KEY

PROMPT = """Using web search, find a short factual overview of the Indian healthcare company below. You MUST use
the search tool before answering; do not rely on anything you already know.

Company: {name}
Sector (as tracked internally): {sector}
Headquarters (as tracked internally): {hq}
What we already know from its deal history: {deal_context}

Write ONE or TWO sentences, in plain prose, stating only what you can confirm from search results: what the
company does, and where it is based if not already given above. No opinions, no valuation claims, no marketing
language, no speculation about the deal itself. If search turns up nothing reliable about this specific company,
reply with exactly: {sentinel}
Reply with the overview sentence(s) only, or the sentinel. Nothing else."""


def _gemini_grounded(prompt: str) -> str:
    if not ENRICH_GEMINI_API_KEY or not config.GEMINI_MODEL:
        raise RuntimeError("ENRICH_GEMINI_API_KEY (or GEMINI_API_KEY) and GEMINI_MODEL must be set")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0.1},
    }
    r = requests.post(url, json=body, headers={"x-goog-api-key": ENRICH_GEMINI_API_KEY}, timeout=45)
    if r.status_code == 429:
        # Surface Google's own message instead of guessing: a 429 here can mean a per-day quota,
        # a per-minute rate limit, or (for grounded requests specifically) a free-tier restriction
        # that needs a billing account attached -- each needs a different fix, so show which it is.
        raise RuntimeError(f"Gemini 429: {r.text[:500]}")
    if r.status_code >= 400:
        raise RuntimeError(f"Gemini HTTP {r.status_code}: {r.text[:300]}")
    try:
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError, ValueError) as e:
        raise RuntimeError(f"Unexpected Gemini response: {e}")


def run(dry_run: bool = False, client: IngestClient | None = None, call_fn=None) -> dict:
    stats = dict(checked=0, written=0, no_overview=0, failed=0)
    client = client or IngestClient()
    call_fn = call_fn or _gemini_grounded

    delay = float(os.getenv("ENRICH_CALL_DELAY_SECONDS", "6"))
    targets = client.get_enrichment_targets(limit=ENRICH_MAX_PER_RUN)
    for i, e in enumerate(targets):
        if i > 0:
            time.sleep(delay)  # stay under the grounded-search free tier's per-minute limit
        stats["checked"] += 1
        prompt = PROMPT.format(
            name=e["entity_name"], sector=e.get("primary_sector") or "not stated",
            hq=e.get("headquarters") or "not stated",
            deal_context=e.get("deal_context") or "no details stored", sentinel=NO_OVERVIEW,
        )
        try:
            text = call_fn(prompt)
        except Exception as ex:  # quota, network, bad response: skip this one, keep going
            log.warning("enrichment failed for %s: %s", e["entity_name"], ex)
            stats["failed"] += 1
            continue
        if not text or NO_OVERVIEW in text or len(text) < 20:
            stats["no_overview"] += 1
            continue
        description = text.strip().strip('"')[:600]
        if dry_run:
            print(f"{e['entity_name']}: {description}")
        else:
            if client.send_entity_description(e["entity_id"], description):
                stats["written"] += 1
    log.info("stats: %s", stats)
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    try:
        print(run(dry_run=args.dry_run))
    except Exception as e:
        log.error("enrich_companies failed: %s", e)
        sys.exit(1)
