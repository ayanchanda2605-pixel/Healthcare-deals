import json
from dataclasses import dataclass
from backend.config import SOURCES_FILE


@dataclass
class Source:
    name: str
    site: str
    feed: str
    verified: bool


def load_sources(only_verified: bool = True) -> list[Source]:
    raw = json.loads(SOURCES_FILE.read_text(encoding="utf-8"))
    out = [Source(s["name"], s.get("site", ""), s.get("feed", ""), bool(s.get("verified"))) for s in raw["sources"]]
    return [s for s in out if s.feed and (s.verified or not only_verified)]
