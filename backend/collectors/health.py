"""Lightweight per-source collection health tracking.

Keeps one small JSON file (data/source_health.json) with, per source name:
  - last_attempt / last_success  (ISO timestamps)
  - method                       ("rss" | "sitemap" | "search")
  - articles_found / new_articles (counts from the most recent attempt)
  - consecutive_failures
  - last_error                   (string, cleared on success)
  - status                       ("ok" | "degraded" | "down") - derived, not stored blindly

No database schema change. No new dependency. Safe to import from any
collector or from pipeline.py. If the file is missing or unreadable, every
function degrades to a no-op / empty dict rather than raising, so a health-
tracking bug can never take down a collection run.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HEALTH_FILE = Path("data/source_health.json")

# A source is "down" once it's failed this many runs in a row, "degraded"
# before that. Tune freely - these are just display thresholds.
DOWN_AFTER = 5
DEGRADED_AFTER = 2


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load(path: Path | None = None) -> dict[str, Any]:
    # path defaults to None, not HEALTH_FILE, so a test (or caller) that monkeypatches
    # health.HEALTH_FILE after import still takes effect -- a default bound at def time
    # would freeze the original path forever, regardless of later patching.
    path = path or HEALTH_FILE
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _save(data: dict[str, Any], path: Path | None = None) -> None:
    path = path or HEALTH_FILE
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2, sort_keys=True), encoding="utf-8")
    except OSError:
        # Health tracking must never break a collection run.
        pass


def record_success(
    source_name: str,
    *,
    method: str,
    articles_found: int,
    new_articles: int,
    path: Path | None = None,
) -> None:
    data = _load(path)
    entry = data.get(source_name, {})
    entry.update(
        {
            "last_attempt": _now(),
            "last_success": _now(),
            "method": method,
            "articles_found": articles_found,
            "new_articles": new_articles,
            "consecutive_failures": 0,
            "last_error": None,
        }
    )
    data[source_name] = entry
    _save(data, path)


def record_failure(
    source_name: str,
    *,
    method: str,
    error: str,
    path: Path | None = None,
) -> None:
    data = _load(path)
    entry = data.get(source_name, {})
    entry.update(
        {
            "last_attempt": _now(),
            "method": method,
            "consecutive_failures": entry.get("consecutive_failures", 0) + 1,
            "last_error": error[:300],  # keep the file small
        }
    )
    data[source_name] = entry
    _save(data, path)


def status_of(entry: dict[str, Any]) -> str:
    """Derive a display status from a stored health entry. Never trust a
    stored 'status' field directly - always recompute, so a stale write
    can't claim a source is healthy forever."""
    failures = entry.get("consecutive_failures", 0)
    if failures >= DOWN_AFTER:
        return "down"
    if failures >= DEGRADED_AFTER:
        return "degraded"
    if entry.get("last_success"):
        return "ok"
    return "unknown"


def summary(path: Path | None = None) -> list[dict[str, Any]]:
    """Return a list of {name, status, ...entry} for every tracked source,
    suitable for surfacing on an admin/methodology page."""
    data = _load(path)
    out = []
    for name, entry in sorted(data.items()):
        out.append({"name": name, "status": status_of(entry), **entry})
    return out
