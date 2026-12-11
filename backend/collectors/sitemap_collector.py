"""Sitemap-based article discovery, for sources with no usable RSS feed.

Discovery order per source:
  1. If source.sitemap is set in data/sources.json, use it directly.
  2. Else fetch {site}/robots.txt and take every 'Sitemap:' line it lists.
  3. Else fall back to guessing {site}/news-sitemap.xml and {site}/sitemap.xml.

If a sitemap is a <sitemapindex> (an index of child sitemaps, common on
large news sites), this fetches child sitemaps whose URL looks like it
holds recent/news content - one level deep only, bounded by
MAX_CHILD_SITEMAPS, so a single source can never balloon into hundreds of
requests.

Entries are filtered to `max_age_days` and through a small keyword gate
before being returned. An unfiltered newspaper sitemap is almost entirely
irrelevant to healthcare deals, and feeding all of it into the AI triage
step would blow through the free-tier call budget for no benefit. Final
relevance is still decided by the existing pipeline (prefilter + triage +
extraction) - this gate only cuts obvious noise before that point.

Reuses rss_collector's URL normalisation / hashing / excerpt cleaning so a
story discovered via sitemap and the same story discovered later via RSS
hash identically and dedupe correctly.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urljoin
from xml.etree import ElementTree as ET

import requests

from backend.config import HTTP_TIMEOUT, USER_AGENT
from backend.collectors.source_registry import Source
from backend.collectors.rss_collector import normalise_url, content_hash
from backend.collectors import health

log = logging.getLogger("collector")

NS = {
    "sm": "http://www.sitemaps.org/schemas/sitemap/0.9",
    "news": "http://www.google.com/schemas/sitemap-news/0.9",
}

# Cuts obvious noise before the AI triage step. Final classification still
# happens downstream - this is cost control, not the real relevance filter.
KEYWORD_GATE = re.compile(
    r"acqui|merger|\bstake\b|invest|fund(ing|s)?\b|raise[sd]?\b|\bipo\b|\bqip\b|"
    r"joint venture|\bjv\b|licen[cs]|stake sale|buyout|takeover|divest|"
    r"hospital|pharma|diagnos|biotech|medtech|medical device|health[ -]?tech|"
    r"healthcare",
    re.IGNORECASE,
)

MAX_AGE_DAYS_DEFAULT = 3
MAX_CHILD_SITEMAPS = 3
MAX_URLS_PER_SITEMAP = 500


def _get(url: str) -> bytes | None:
    try:
        r = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=HTTP_TIMEOUT)
        if r.status_code == 200:
            return r.content
        log.warning("sitemap fetch %s returned %s", url, r.status_code)
    except requests.RequestException as e:
        log.warning("sitemap fetch %s failed: %s", url, e)
    return None


def discover_sitemap_urls(site: str) -> list[str]:
    """Candidate sitemap URLs for a homepage, trying robots.txt first."""
    found = []
    robots = _get(urljoin(site, "/robots.txt"))
    if robots:
        for line in robots.decode("utf-8", "ignore").splitlines():
            if line.lower().startswith("sitemap:"):
                found.append(line.split(":", 1)[1].strip())
    if not found:
        found = [urljoin(site, "/news-sitemap.xml"), urljoin(site, "/sitemap.xml")]
    return found


def _parse_lastmod(text: str | None) -> datetime | None:
    if not text:
        return None
    try:
        return datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    except ValueError:
        return None


def _looks_like_news_child(url: str) -> bool:
    u = url.lower()
    year = datetime.now(timezone.utc).year
    return any(tok in u for tok in ("news", "article", str(year), str(year - 1)))


def _parse_sitemap(content: bytes, cutoff: datetime) -> tuple[list[dict], list[str]]:
    """Returns (entries, child_sitemap_urls). An index returns only children."""
    try:
        root = ET.fromstring(content)
    except ET.ParseError as e:
        log.warning("could not parse sitemap XML: %s", e)
        return [], []

    if root.tag.lower().endswith("sitemapindex"):
        children = [
            loc.strip()
            for sm in root.findall("sm:sitemap", NS)
            if (loc := sm.findtext("sm:loc", default="", namespaces=NS))
        ]
        return [], children

    entries = []
    for url_el in root.findall("sm:url", NS)[:MAX_URLS_PER_SITEMAP]:
        loc = (url_el.findtext("sm:loc", default="", namespaces=NS) or "").strip()
        if not loc:
            continue
        title = (url_el.findtext("news:news/news:title", default="", namespaces=NS) or "").strip()
        pub = (url_el.findtext("news:news/news:publication_date", default="", namespaces=NS) or "").strip()
        lastmod = (url_el.findtext("sm:lastmod", default="", namespaces=NS) or "").strip()
        date = _parse_lastmod(pub) or _parse_lastmod(lastmod)
        if date and date < cutoff:
            continue
        if not title:
            # No <news:news> title extension - use the URL's last path segment
            # as a rough stand-in. The pipeline reads the real article text
            # later; this is only for the keyword gate and a display fallback.
            title = loc.rstrip("/").rsplit("/", 1)[-1].replace("-", " ")
        entries.append({"url": loc, "title": title, "date": date})
    return entries, []


def collect(source: Source, max_age_days: int = MAX_AGE_DAYS_DEFAULT) -> list[dict]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=max_age_days)
    seeds = [source.sitemap] if getattr(source, "sitemap", "") else discover_sitemap_urls(source.site)

    all_entries: list[dict] = []
    seen_children = 0
    for seed in seeds:
        content = _get(seed)
        if content is None:
            continue
        entries, children = _parse_sitemap(content, cutoff)
        all_entries.extend(entries)
        for child in children:
            if seen_children >= MAX_CHILD_SITEMAPS:
                break
            if not _looks_like_news_child(child):
                continue
            seen_children += 1
            child_content = _get(child)
            if child_content:
                child_entries, _ = _parse_sitemap(child_content, cutoff)
                all_entries.extend(child_entries)
        if all_entries:
            break  # first seed that actually yields entries is enough

    if not all_entries:
        health.record_failure(source.name, method="sitemap", error="no sitemap reachable or no recent entries")
        return []

    articles = []
    for e in all_entries:
        if not (KEYWORD_GATE.search(e["title"]) or KEYWORD_GATE.search(e["url"])):
            continue
        date_str = e["date"].strftime("%Y-%m-%d") if e["date"] else None
        articles.append({
            "headline": e["title"][:300],
            "publisher": source.name,
            "canonical_url": normalise_url(e["url"]),
            "original_url": e["url"],
            "publication_date": date_str,
            "permitted_text_excerpt": "",
            "content_hash": content_hash(e["title"], e["url"]),
            "processing_status": "pending",
            "source_kind": source.kind,
            "triage": True,  # sitemap discovery is noisy by nature - always triage
        })

    health.record_success(source.name, method="sitemap", articles_found=len(all_entries), new_articles=len(articles))
    return articles
