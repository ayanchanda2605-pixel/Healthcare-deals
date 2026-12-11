"""Search-engine discovery via Bing News' RSS endpoint.

Bing serves a documented, unauthenticated RSS format for news search:
    https://www.bing.com/news/search?q=<query>&format=rss
Checked manually: bing.com/robots.txt does not disallow /news/search for the
default user-agent (*). Re-check periodically - robots.txt can change.
Google News was considered and rejected: its robots.txt disallows
automated access to /rss/search entirely.

This is a supplementary discovery channel, not a per-source collector - one
call can surface a relevant deal from a publisher that isn't in your source
list at all. To stay polite and avoid hammering the endpoint, each run only
issues a small, bounded number of queries:
  - BROAD_QUERIES: a fixed list of deal-type + sector queries, run every cycle.
  - a rotating slice of the entity watchlist (data/watchlist.json),
    ENTITIES_PER_RUN names per cycle. A cursor file persists position between
    runs (data/.watchlist_cursor.json) so the whole list is covered gradually
    rather than spiking request volume once an hour.

Every returned article still goes through the normal pipeline: prefilter,
triage, extraction, dedup. This module only discovers candidate URLs - it
never asserts a transaction happened.
"""
from __future__ import annotations

import json
import logging
import time
from pathlib import Path

import feedparser
import requests

from backend.config import HTTP_TIMEOUT, USER_AGENT
from backend.collectors.rss_collector import normalise_url, content_hash, clean_excerpt
from backend.collectors import health

log = logging.getLogger("collector")

SEARCH_URL = "https://www.bing.com/news/search"
SOURCE_NAME = "Bing News search"

WATCHLIST_FILE = Path("data/watchlist.json")
CURSOR_FILE = Path("data/.watchlist_cursor.json")
ENTITIES_PER_RUN = 15
REQUEST_DELAY_SECONDS = 1.5

BROAD_QUERIES = [
    "healthcare acquisition India",
    "hospital acquisition India",
    "pharma acquisition India",
    "pharmaceutical merger India",
    "diagnostics acquisition India",
    "medical devices acquisition India",
    "healthcare private equity India",
    "healthcare venture capital funding India",
    "healthcare IPO India",
    "hospital chain stake sale India",
    "biotech funding India",
    "health tech startup funding India",
]


def _load_watchlist() -> list[str]:
    try:
        data = json.loads(WATCHLIST_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []
    names: list[str] = []
    for key, group in data.items():
        if key.startswith("_"):
            continue
        if isinstance(group, list):
            names.extend(group)
    return names


def _next_entity_slice(all_names: list[str], n: int) -> list[str]:
    if not all_names:
        return []
    try:
        cursor = json.loads(CURSOR_FILE.read_text(encoding="utf-8")).get("index", 0)
    except (FileNotFoundError, json.JSONDecodeError):
        cursor = 0
    cursor %= len(all_names)
    doubled = all_names + all_names
    sl = doubled[cursor:cursor + n]
    try:
        CURSOR_FILE.parent.mkdir(parents=True, exist_ok=True)
        CURSOR_FILE.write_text(json.dumps({"index": (cursor + n) % len(all_names)}), encoding="utf-8")
    except OSError:
        pass
    return sl


def _search(query: str) -> list[dict] | None:
    """Returns None on a hard failure (so the caller can tell that apart from
    'zero relevant results'), or a list (possibly empty) on success."""
    try:
        r = requests.get(
            SEARCH_URL,
            params={"q": query, "format": "rss"},
            headers={"User-Agent": USER_AGENT},
            timeout=HTTP_TIMEOUT,
        )
        if r.status_code != 200:
            log.warning("bing search %r returned %s", query, r.status_code)
            return None
    except requests.RequestException as e:
        log.warning("bing search %r failed: %s", query, e)
        return None

    parsed = feedparser.parse(r.content)
    articles = []
    for e in parsed.entries:
        link, title = e.get("link"), (e.get("title") or "").strip()
        if not link or not title:
            continue
        source_field = e.get("source")
        publisher = source_field.get("title") if isinstance(source_field, dict) else None
        articles.append({
            "headline": title,
            "publisher": publisher or SOURCE_NAME,
            "canonical_url": normalise_url(link),
            "original_url": link,
            "publication_date": None,  # Bing's RSS omits a reliable date; extraction states/infers it
            "permitted_text_excerpt": clean_excerpt(e.get("summary", "")),
            "content_hash": content_hash(title, link),
            "processing_status": "pending",
            "source_kind": "news",
            "triage": True,
        })
    return articles


def collect() -> list[dict]:
    queries = list(BROAD_QUERIES)
    entities = _next_entity_slice(_load_watchlist(), ENTITIES_PER_RUN)
    queries += [f"{name} acquisition OR funding OR investment India" for name in entities]

    all_articles: list[dict] = []
    seen_hashes: set[str] = set()
    hard_failures = 0
    for i, q in enumerate(queries):
        result = _search(q)
        if result is None:
            hard_failures += 1
        else:
            for a in result:
                if a["content_hash"] not in seen_hashes:
                    seen_hashes.add(a["content_hash"])
                    all_articles.append(a)
        if i < len(queries) - 1:
            time.sleep(REQUEST_DELAY_SECONDS)

    if hard_failures == len(queries):
        health.record_failure(SOURCE_NAME, method="search", error="every query failed")
    else:
        health.record_success(
            SOURCE_NAME, method="search",
            articles_found=len(all_articles), new_articles=len(all_articles),
        )
    return all_articles
