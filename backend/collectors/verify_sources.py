"""Run this to see which candidate feeds actually work. It changes nothing."""
import feedparser
from backend.config import SOURCES_FILE
from backend.collectors.source_registry import load_sources
from backend.collectors.rss_collector import fetch_feed

if __name__ == "__main__":
    for s in load_sources(only_verified=False):
        content = fetch_feed(s.feed)
        if content is None:
            print(f"FAIL   {s.name}: could not fetch {s.feed}")
            continue
        n = len(feedparser.parse(content).entries)
        print(f"{'OK  ' if n else 'EMPTY'}  {s.name}: {n} entries")
    print(f"\nIf a feed is OK and its terms allow automated reading, set verified=true in {SOURCES_FILE}")
