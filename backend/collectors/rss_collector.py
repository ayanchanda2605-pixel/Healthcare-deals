"""RSS collection. A failing source returns an empty list and never stops other sources."""
import hashlib
import html
import logging
import re
import time
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import feedparser
import requests

from backend.config import HTTP_TIMEOUT, MAX_RETRIES, USER_AGENT
from backend.collectors.source_registry import Source
from backend.collectors import health

log = logging.getLogger("collector")
TRACKING = re.compile(r"^(utm_|fbclid|gclid|ref$|ref_src|cmp|source$)")


def normalise_url(url: str) -> str:
    p = urlparse(url.strip())
    query = [(k, v) for k, v in parse_qsl(p.query) if not TRACKING.match(k.lower())]
    path = p.path.rstrip("/") or "/"
    return urlunparse((p.scheme.lower() or "https", p.netloc.lower(), path, "", urlencode(query), ""))


def content_hash(headline: str, url: str) -> str:
    return hashlib.sha256(f"{headline.strip().lower()}|{normalise_url(url)}".encode()).hexdigest()


def clean_excerpt(text: str, limit: int = 500) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    return re.sub(r"\s+", " ", text).strip()[:limit]


def _iso_date(entry) -> str | None:
    for key in ("published_parsed", "updated_parsed"):
        t = entry.get(key)
        if t:
            return datetime(*t[:6], tzinfo=timezone.utc).strftime("%Y-%m-%d")
    return None


def fetch_feed(url: str) -> bytes | None:
    delay = 2
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            r = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=HTTP_TIMEOUT)
            if r.status_code == 200:
                return r.content
            if r.status_code in (401, 403, 404, 410):  # blocked or gone: do not hammer or work around it
                log.warning("feed %s returned %s, giving up", url, r.status_code)
                return None
            log.warning("feed %s returned %s (attempt %s)", url, r.status_code, attempt)
        except requests.RequestException as e:
            log.warning("feed %s failed: %s (attempt %s)", url, e, attempt)
        time.sleep(delay)
        delay *= 2
    return None


def parse_feed(content: bytes, source: Source) -> list[dict]:
    parsed = feedparser.parse(content)
    articles = []
    for e in parsed.entries:
        link, title = e.get("link"), (e.get("title") or "").strip()
        if not link or not title:
            continue
        articles.append({
            "headline": html.unescape(title),
            "publisher": source.name,
            "canonical_url": normalise_url(link),
            "original_url": link,
            "publication_date": _iso_date(e),
            "permitted_text_excerpt": clean_excerpt(e.get("summary", "")),
            "content_hash": content_hash(title, link),
            "processing_status": "pending",
            "source_kind": source.kind,
            "triage": source.triage,
        })
    return articles


def collect(source: Source) -> list[dict]:
    content = fetch_feed(source.feed)
    if content is None:
        health.record_failure(source.name, method="rss", error="fetch failed, blocked, or gone")
        return []
    try:
        articles = parse_feed(content, source)
    except Exception as e:  # malformed feed
        log.warning("could not parse %s: %s", source.name, e)
        health.record_failure(source.name, method="rss", error=f"parse error: {e}")
        return []
    health.record_success(source.name, method="rss", articles_found=len(articles), new_articles=len(articles))
    return articles
