"""Group articles about the same deal. Uncertain matches stay separate and are flagged."""
import re
from datetime import date
from difflib import SequenceMatcher

SUFFIX = re.compile(r"\b(private|pvt|limited|ltd|inc|llc|llp|corp|corporation|company|co|plc|the)\b\.?")
TYPE_GROUP = {
    "acquisition": "ma", "minority_stake": "ma", "divestment": "ma", "merger": "ma",
    "pe_investment": "capital", "vc_funding": "capital",
    "ipo": "market", "follow_on_offer": "market", "preferential_allotment": "market", "qip": "market",
    "joint_venture": "strategic", "licensing": "strategic", "strategic_partnership": "strategic", "other": "other",
}


def norm(name: str) -> str:
    n = re.sub(r"[^a-z0-9\s]", " ", name.lower().replace("&", " and "))
    return re.sub(r"\s+", " ", SUFFIX.sub(" ", n)).strip()


def _sim(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio()


def _names(lst: list[str]) -> list[str]:
    return sorted(norm(x) for x in lst if x)


def _month(d: str | None) -> str:
    return d[:7] if d else "undated"


def dedup_key(rec: dict) -> str:
    return "|".join([",".join(_names(rec["acquirers"])), ",".join(_names(rec["targets"])),
                     TYPE_GROUP.get(rec["transaction_type"], "other"), _month(rec.get("announcement_date"))])


def _days_apart(a: str | None, b: str | None) -> int | None:
    try:
        return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def same_deal(a: dict, b: dict) -> str:
    """Returns 'same', 'maybe' or 'different'."""
    if TYPE_GROUP.get(a["transaction_type"]) != TYPE_GROUP.get(b["transaction_type"]):
        return "different"
    ta, tb = _names(a["targets"]), _names(b["targets"])
    aa, ab = _names(a["acquirers"]), _names(b["acquirers"])
    if not ta or not tb:
        return "different"
    t_sim = max(_sim(x, y) for x in ta for y in tb)
    a_sim = max((_sim(x, y) for x in aa for y in ab), default=0.0)
    gap = _days_apart(a.get("announcement_date"), b.get("announcement_date"))
    near = gap is None or gap <= 45
    if t_sim >= 0.9 and (a_sim >= 0.9 or not aa or not ab) and near:
        return "same"
    if t_sim >= 0.75 and near:
        return "maybe"
    return "different"


def merge_records(records: list[dict]) -> list[dict]:
    """records: transaction dicts each with 'source_urls'. Merges only confident matches."""
    merged: list[dict] = []
    for rec in records:
        placed = False
        for m in merged:
            verdict = same_deal(m, rec)
            if verdict == "same":
                m["source_urls"] = list(dict.fromkeys(m["source_urls"] + rec["source_urls"]))
                _record_conflicts(m, rec)
                for k in ("transaction_value", "stake_percentage", "agreement_date", "completion_date", "strategic_rationale"):
                    if m.get(k) is None and rec.get(k) is not None:
                        m[k] = rec[k]
                        if k == "transaction_value":
                            m["original_currency"], m["value_unit"], m["value_basis"] = rec["original_currency"], rec["value_unit"], rec["value_basis"]
                m["confidence_score"] = max(m["confidence_score"], rec["confidence_score"])
                placed = True
                break
            if verdict == "maybe":
                rec.setdefault("warnings", []).append(f"possible duplicate of: {m['transaction_title']}")
        if not placed:
            merged.append(rec)
    for m in merged:
        m["dedup_key"] = dedup_key(m)
    return merged


def _record_conflicts(base: dict, other: dict) -> None:
    """Different reported values are recorded, never silently reconciled."""
    for field in ("transaction_value", "stake_percentage"):
        a, b = base.get(field), other.get(field)
        if a is not None and b is not None and a != b:
            base.setdefault("conflicting_values", []).append({field: [a, b], "sources": other["source_urls"]})
            base.setdefault("warnings", []).append(f"sources disagree on {field}: {a} vs {b}")
