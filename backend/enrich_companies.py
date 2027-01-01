"""Writes a short, factual company overview for companies that have a published deal but no profile blurb yet.

Two-step, not grounded Gemini: Tavily does the web search (free, no card required, 1,000 searches/month),
then a plain Gemini call -- no search tool, no grounding -- summarizes ONLY what Tavily returned into 1-2
sentences. Gemini's own Google Search grounding tool was tried first but needs a billing account linked to
the project even at zero usage; this avoids that entirely, and keeps the same "never fabricate" rule: if
Tavily finds nothing usable, no description is written rather than guessed.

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

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")

# Deliberately its own key, separate from the main pipeline's GEMINI_API_KEY: the main pipeline runs
# hourly and can burn through a shared free-tier daily quota well before this job gets a turn. Falls
# back to the shared key only if no dedicated one is configured, so this still works before that's set up.
ENRICH_GEMINI_API_KEY = os.getenv("ENRICH_GEMINI_API_KEY") or config.GEMINI_API_KEY

SUMMARISE_PROMPT = """Below are web search results about an Indian healthcare company. Using ONLY the text given
below -- nothing you already know -- write ONE or TWO sentences stating what the company does and where it is
based, if that is stated. No opinions, no valuation claims, no marketing language, no speculation. If none of
the text below is clearly about this specific company, or says nothing concrete about what it does, reply with
exactly: {sentinel}

Company: {name}
Sector (as tracked internally): {sector}
Headquarters (as tracked internally): {hq}
What we already know from its deal history: {deal_context}

Search results:
{search_results}

Reply with the overview sentence(s) only, or the sentinel. Nothing else."""


def _tavily_search(query: str) -> str:
    """Returns a few search-result snippets as plain text, or '' if Tavily found nothing."""
    if not TAVILY_API_KEY:
        raise RuntimeError("TAVILY_API_KEY must be set")
    r = requests.post(
        "https://api.tavily.com/search",
        json={"api_key": TAVILY_API_KEY, "query": query, "search_depth": "basic", "max_results": 4},
        timeout=30,
    )
    if r.status_code >= 400:
        raise RuntimeError(f"Tavily HTTP {r.status_code}: {r.text[:300]}")
    results = r.json().get("results", [])
    if not results:
        return ""
    return "\n\n".join(f"- {x.get('title', '')}: {x.get('content', '')[:500]}" for x in results)


def _gemini_plain(prompt: str) -> str:
    if not ENRICH_GEMINI_API_KEY or not config.GEMINI_MODEL:
        raise RuntimeError("ENRICH_GEMINI_API_KEY (or GEMINI_API_KEY) and GEMINI_MODEL must be set")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    body = {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.1}}
    r = requests.post(url, json=body, headers={"x-goog-api-key": ENRICH_GEMINI_API_KEY}, timeout=45)
    if r.status_code >= 400:
        raise RuntimeError(f"Gemini HTTP {r.status_code}: {r.text[:300]}")
    try:
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError, ValueError) as e:
        raise RuntimeError(f"Unexpected Gemini response: {e}")


def _build_overview(entity: dict, search_fn=None, summarise_fn=None) -> str | None:
    search_fn = search_fn or _tavily_search
    summarise_fn = summarise_fn or _gemini_plain

    name = entity["entity_name"]
    search_results = search_fn(f"{name} India healthcare company overview")
    if not search_results:
        return None
    prompt = SUMMARISE_PROMPT.format(
        name=name, sector=entity.get("primary_sector") or "not stated",
        hq=entity.get("headquarters") or "not stated",
        deal_context=entity.get("deal_context") or "no details stored",
        search_results=search_results, sentinel=NO_OVERVIEW,
    )
    text = summarise_fn(prompt)
    if not text or NO_OVERVIEW in text or len(text) < 20:
        return None
    description = text.strip().strip('"')[:600]

    # Guard against the summary being about the wrong thing entirely: search results for an ambiguous or
    # code-like name (e.g. a drug candidate code that was mis-tracked as a company) can come back full of
    # text about a DIFFERENT, related company instead. If the entity's own name doesn't appear anywhere in
    # the summary, don't trust it -- same "never fabricate" rule, just catching a subtler failure mode.
    name_token = name.split()[0].strip(",.-").lower()
    if len(name_token) >= 3 and name_token not in description.lower():
        return None
    return description


def run(dry_run: bool = False, client: IngestClient | None = None, build_fn=None) -> dict:
    stats = dict(checked=0, written=0, no_overview=0, failed=0)
    client = client or IngestClient()
    build_fn = build_fn or _build_overview

    delay = float(os.getenv("ENRICH_CALL_DELAY_SECONDS", "2"))
    targets = client.get_enrichment_targets(limit=ENRICH_MAX_PER_RUN)
    for i, e in enumerate(targets):
        if i > 0:
            time.sleep(delay)
        stats["checked"] += 1
        try:
            description = build_fn(e)
        except Exception as ex:  # quota, network, bad response: skip this one, keep going
            log.warning("enrichment failed for %s: %s", e["entity_name"], ex)
            stats["failed"] += 1
            continue
        if not description:
            stats["no_overview"] += 1
            continue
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
