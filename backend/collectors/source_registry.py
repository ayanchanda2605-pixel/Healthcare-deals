import json
from dataclasses import dataclass
from backend.config import SOURCES_EXTRA_FILE, SOURCES_FILE


@dataclass
class Source:
    name: str
    site: str
    feed: str
    verified: bool
    kind: str = "news"      # news = general business news, filing = official exchange/regulator notice
    triage: bool = True     # general feeds are screened in one cheap batch call before extraction
    method: str = "rss"     # rss | sitemap - which collector reads this source
    sitemap: str = ""       # optional explicit sitemap URL; "" = auto-discover from site/robots.txt


def _read(path) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8")).get("sources", [])


def load_sources(only_verified: bool = True) -> list[Source]:
    """data/sources.json holds YOUR verified choices and wins. data/sources.extra.json adds new
    candidates that are only used once you copy them across and set verified=true."""
    raw = _read(SOURCES_FILE)
    have = {s.get("feed") or s["name"] for s in raw}
    raw += [s for s in _read(SOURCES_EXTRA_FILE) if (s.get("feed") or s["name"]) not in have]
    out = []
    for s in raw:
        kind = "filing" if s.get("kind") == "filing" else "news"
        method = s.get("method") if s.get("method") in ("rss", "sitemap") else "rss"
        out.append(Source(
            s["name"], s.get("site", ""), s.get("feed", ""), bool(s.get("verified")), kind,
            bool(s.get("triage", kind == "news")), method, s.get("sitemap", ""),
        ))
    # A sitemap-method source has no feed URL by design (it's discovered live from
    # the site), so the old "must have a feed" gate would silently drop every one.
    # Keep: verified rss sources with a feed, OR verified sitemap sources with a site.
    return [
        s for s in out
        if (s.verified or not only_verified)
        and ((s.method == "rss" and s.feed) or (s.method == "sitemap" and s.site))
    ]
