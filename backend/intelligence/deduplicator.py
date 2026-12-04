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


TRAILING = re.compile(r"\s(sa|ag|gmbh|bv|nv|spa|srl|sarl|pte)$")  # foreign legal forms, only at the end


def norm(name: str) -> str:
    n = re.sub(r"[^a-z0-9\s]", " ", name.lower().replace("&", " and "))
    n = re.sub(r"\s+", " ", SUFFIX.sub(" ", n)).strip()
    return TRAILING.sub("", n).strip()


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


def _acquirer_match(aa: list[str], ab: list[str]) -> bool:
    """Close spelling, or one name's words are all inside the other ('zydus' vs 'zydus lifesciences')."""
    for x in aa:
        for y in ab:
            if _sim(x, y) >= 0.9:
                return True
            tx, ty = set(x.split()), set(y.split())
            if tx and ty and (tx <= ty or ty <= tx):
                return True
    return False


def same_deal(a: dict, b: dict) -> str:
    """Returns 'same', 'maybe' or 'different'."""
    if TYPE_GROUP.get(a["transaction_type"]) != TYPE_GROUP.get(b["transaction_type"]):
        return "different"
    ta, tb = _names(a["targets"]), _names(b["targets"])
    aa, ab = _names(a["acquirers"]), _names(b["acquirers"])
    if not ta or not tb:
        return "different"
    t_sim = max(_sim(x, y) for x in ta for y in tb)
    a_ok = _acquirer_match(aa, ab)
    gap = _days_apart(a.get("announcement_date"), b.get("announcement_date"))
    near = gap is None or gap <= 45
    if t_sim >= 0.9 and (a_ok or not aa or not ab) and near:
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
                if m.get("date_inferred") and not rec.get("date_inferred") and rec.get("announcement_date"):
                    m["announcement_date"], m["date_inferred"] = rec["announcement_date"], False  # a stated date beats a guessed one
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
    """Different reported figures are recorded, never silently reconciled.
    Values in different currencies or units are NOT called a disagreement: they may be one price
    quoted in several currencies. No conversion is applied."""
    a, b = base.get("transaction_value"), other.get("transaction_value")
    if a is not None and b is not None:
        ua = (base.get("original_currency"), base.get("value_unit"))
        ub = (other.get("original_currency"), other.get("value_unit"))
        if ua != ub or a != b:
            base.setdefault("conflicting_values", []).append({
                "transaction_value": [{"value": a, "currency": ua[0], "unit": ua[1]},
                                      {"value": b, "currency": ub[0], "unit": ub[1]}],
                "sources": other["source_urls"]})
            if ua == ub:
                base["value_conflict"] = True
                base.setdefault("warnings", []).append(f"sources disagree on transaction_value: {a} vs {b}")
            else:
                base.setdefault("warnings", []).append(
                    f"sources give the value in different currencies/units, no conversion applied: "
                    f"{a} {ua[0]} {ua[1]} vs {b} {ub[0]} {ub[1]}")
    c, d = base.get("stake_percentage"), other.get("stake_percentage")
    if c is not None and d is not None and c != d:
        base["value_conflict"] = True
        base.setdefault("conflicting_values", []).append({"stake_percentage": [c, d], "sources": other["source_urls"]})
        base.setdefault("warnings", []).append(f"sources disagree on stake_percentage: {c} vs {d}")


def from_state(row: dict) -> dict:
    """Turn a row from /api/internal/state (recent or deleted deal) into a record same_deal() can compare."""
    split = lambda v: [x for x in (v or "").split("||") if x]
    return {"transaction_type": row.get("transaction_type") or "other", "announcement_date": row.get("announcement_date"),
            "acquirers": split(row.get("acquirers")), "targets": split(row.get("targets")),
            "dedup_key": row.get("dedup_key"), "deleted": bool(row.get("deleted"))}


def match_known(records: list[dict], known_rows: list[dict]) -> tuple[list[dict], int]:
    """Re-use the stored dedup_key for deals already in the database (names or months differ slightly), and
    drop records that match a deal you deleted. Returns (records, number_dropped_as_deleted)."""
    known = [from_state(r) for r in known_rows]
    out, dropped = [], 0
    for rec in records:
        hit = next((k for k in known if same_deal(k, rec) == "same"), None)
        if hit and hit["deleted"]:
            dropped += 1
            continue
        if hit:
            rec["dedup_key"] = hit["dedup_key"]
        out.append(rec)
    return out, dropped
