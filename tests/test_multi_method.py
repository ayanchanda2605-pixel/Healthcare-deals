"""Standalone tests for the new multi-method collectors, using synthetic
XML/RSS fixtures (no real network calls). Run with: pytest tests/ -q
"""
import json
from datetime import datetime, timedelta, timezone

import pytest

from backend.collectors import sitemap_collector as sm
from backend.collectors import bing_collector as bc
from backend.collectors import health
from backend.collectors.source_registry import Source, load_sources


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S+00:00")


NEWS_SITEMAP_XML = f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
  <url>
    <loc>https://example.com/news/hospital-chain-acquires-rival-2026</loc>
    <news:news>
      <news:publication_date>{_iso(datetime.now(timezone.utc) - timedelta(days=1))}</news:publication_date>
      <news:title>Hospital chain acquires rival in Rs 500 crore deal</news:title>
    </news:news>
  </url>
  <url>
    <loc>https://example.com/news/cricket-match-result</loc>
    <news:news>
      <news:publication_date>{_iso(datetime.now(timezone.utc) - timedelta(days=1))}</news:publication_date>
      <news:title>India wins the match by 5 wickets</news:title>
    </news:news>
  </url>
  <url>
    <loc>https://example.com/news/old-pharma-deal</loc>
    <news:news>
      <news:publication_date>{_iso(datetime.now(timezone.utc) - timedelta(days=30))}</news:publication_date>
      <news:title>Pharma company raises funding round</news:title>
    </news:news>
  </url>
</urlset>"""

SITEMAP_INDEX_XML = """<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://example.com/sitemap-news-2026.xml</loc></sitemap>
  <sitemap><loc>https://example.com/sitemap-static-pages.xml</loc></sitemap>
</sitemapindex>"""

BING_RSS_XML = """<?xml version="1.0"?>
<rss version="2.0"><channel>
<title>healthcare acquisition India - BingNews</title>
<item>
  <title>Acme Hospitals acquires Beta Diagnostics for Rs 300 crore</title>
  <link>https://news.example.com/acme-beta-deal</link>
  <description>Acme Hospitals announced it has acquired a majority stake.</description>
</item>
<item>
  <title>Weather update for the week</title>
  <link>https://news.example.com/weather</link>
  <description>Rain expected.</description>
</item>
</channel></rss>"""


def test_sitemap_filters_by_date_and_keyword():
    cutoff = datetime.now(timezone.utc) - timedelta(days=3)
    entries, children = sm._parse_sitemap(NEWS_SITEMAP_XML.encode(), cutoff)
    assert children == []
    titles = {e["title"] for e in entries}
    # old pharma deal dropped (too old), cricket kept at parse stage (date filter only)
    assert "Pharma company raises funding round" not in titles
    assert "Hospital chain acquires rival in Rs 500 crore deal" in titles
    assert "India wins the match by 5 wickets" in titles  # keyword gate happens in collect(), not here


def test_sitemap_index_returns_children_not_entries():
    cutoff = datetime.now(timezone.utc) - timedelta(days=3)
    entries, children = sm._parse_sitemap(SITEMAP_INDEX_XML.encode(), cutoff)
    assert entries == []
    assert children == ["https://example.com/sitemap-news-2026.xml",
                         "https://example.com/sitemap-static-pages.xml"]


def test_sitemap_collect_applies_keyword_gate(monkeypatch, tmp_path):
    monkeypatch.setattr(health, "HEALTH_FILE", tmp_path / "source_health.json")

    def fake_get(url):
        if "robots.txt" in url:
            return None  # force fallback to guessed sitemap URLs
        if url.endswith("news-sitemap.xml"):
            return NEWS_SITEMAP_XML.encode()
        return None

    monkeypatch.setattr(sm, "_get", fake_get)
    source = Source(name="Example News", site="https://example.com", feed="", verified=True, method="sitemap")
    articles = sm.collect(source)
    headlines = {a["headline"] for a in articles}
    assert "Hospital chain acquires rival in Rs 500 crore deal" in headlines
    assert "India wins the match by 5 wickets" not in headlines  # cricket: filtered by keyword gate
    assert all(a["source_kind"] == "news" and a["triage"] is True for a in articles)
    # health was recorded
    h = health._load()
    assert h["Example News"]["method"] == "sitemap"
    assert h["Example News"]["consecutive_failures"] == 0


def test_sitemap_collect_records_failure_when_nothing_reachable(monkeypatch, tmp_path):
    # Use an isolated health file: health.py writes to a real, git-tracked path by default,
    # and reusing it here would make this test's result depend on however many times it has
    # run before (consecutive_failures accumulates across runs on the same file).
    monkeypatch.setattr(health, "HEALTH_FILE", tmp_path / "source_health.json")
    monkeypatch.setattr(sm, "_get", lambda url: None)
    source = Source(name="Dead Source", site="https://dead.example.com", feed="", verified=True, method="sitemap")
    articles = sm.collect(source)
    assert articles == []
    h = health._load()
    assert h["Dead Source"]["consecutive_failures"] == 1
    assert h["Dead Source"]["last_error"]


def test_bing_search_parses_rss_and_skips_irrelevant(monkeypatch):
    class FakeResp:
        status_code = 200
        content = BING_RSS_XML.encode()

    monkeypatch.setattr(bc.requests, "get", lambda *a, **k: FakeResp())
    arts = bc._search("healthcare acquisition India")
    assert len(arts) == 2  # _search itself doesn't apply a relevance gate - triage does downstream
    assert arts[0]["headline"].startswith("Acme Hospitals")


def test_bing_collect_rotates_watchlist_cursor(monkeypatch, tmp_path):
    watchlist = {"companies": ["Alpha Co", "Beta Co", "Gamma Co", "Delta Co"]}
    wl_file = tmp_path / "watchlist.json"
    wl_file.write_text(json.dumps(watchlist))
    cursor_file = tmp_path / "cursor.json"
    monkeypatch.setattr(bc, "WATCHLIST_FILE", wl_file)
    monkeypatch.setattr(bc, "CURSOR_FILE", cursor_file)
    monkeypatch.setattr(health, "HEALTH_FILE", tmp_path / "source_health.json")

    calls = []

    def fake_search(query):
        calls.append(query)
        return []

    monkeypatch.setattr(bc, "_search", fake_search)
    monkeypatch.setattr(bc.time, "sleep", lambda s: None)
    monkeypatch.setattr(bc, "ENTITIES_PER_RUN", 2)

    bc.collect()
    first_run_entities = [q.split(" acquisition")[0] for q in calls
                          if q.split(" acquisition")[0] in watchlist["companies"]]
    assert first_run_entities == ["Alpha Co", "Beta Co"]

    calls.clear()
    bc.collect()
    second_run_entities = [q.split(" acquisition")[0] for q in calls
                           if q.split(" acquisition")[0] in watchlist["companies"]]
    assert second_run_entities == ["Gamma Co", "Delta Co"]  # cursor advanced, no repeats


def test_source_registry_accepts_sitemap_sources_without_feed(tmp_path, monkeypatch):
    sources_file = tmp_path / "sources.json"
    extra_file = tmp_path / "sources.extra.json"
    sources_file.write_text(json.dumps({"sources": [
        {"name": "Sitemap Only", "site": "https://example.com", "feed": "", "verified": True, "method": "sitemap"},
        {"name": "No Feed No Method", "site": "https://example.com", "feed": "", "verified": True},
    ]}))
    extra_file.write_text(json.dumps({"sources": []}))

    import backend.config as config
    monkeypatch.setattr(config, "SOURCES_FILE", sources_file)
    monkeypatch.setattr(config, "SOURCES_EXTRA_FILE", extra_file)
    import backend.collectors.source_registry as reg
    monkeypatch.setattr(reg, "SOURCES_FILE", sources_file)
    monkeypatch.setattr(reg, "SOURCES_EXTRA_FILE", extra_file)

    sources = load_sources()
    names = {s.name for s in sources}
    assert "Sitemap Only" in names          # kept: sitemap method only needs a site
    assert "No Feed No Method" not in names  # dropped: rss method with no feed, same as before


def test_health_status_thresholds():
    assert health.status_of({"consecutive_failures": 0, "last_success": "x"}) == "ok"
    assert health.status_of({"consecutive_failures": 2}) == "degraded"
    assert health.status_of({"consecutive_failures": 5}) == "down"
    assert health.status_of({}) == "unknown"
