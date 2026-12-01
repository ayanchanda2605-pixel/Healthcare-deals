"""Business-rule checks applied after the AI output passes the schema."""
import re

from backend import config
from backend.intelligence.schema import Extraction

_NUM = re.compile(r"\d[\d,]*\.?\d*")


def _numbers_in(text: str) -> set[float]:
    out = set()
    for m in _NUM.findall(text):
        try:
            out.add(float(m.replace(",", "")))
        except ValueError:
            pass
    return out


def validate(ex: Extraction, article: dict) -> tuple[Extraction, list[str]]:
    """Returns the cleaned extraction and a list of warnings for the reviewer."""
    warnings: list[str] = []
    text = f"{article.get('headline', '')} {article.get('permitted_text_excerpt', '')}"
    nums = _numbers_in(text)

    # A value or stake the text does not contain was invented. Remove it instead of trusting it.
    if ex.transaction_value is not None and ex.transaction_value not in nums:
        warnings.append(f"value {ex.transaction_value} not found in source text, set to undisclosed")
        ex.transaction_value = None
        ex.value_unit = None
        ex.currency = None
    if ex.stake_percentage is not None and ex.stake_percentage not in nums:
        warnings.append(f"stake {ex.stake_percentage} not found in source text, removed")
        ex.stake_percentage = None
    if ex.investment_amount is not None and ex.investment_amount not in nums:
        warnings.append(f"investment amount {ex.investment_amount} not found in source text, removed")
        ex.investment_amount = None

    excerpt_len = len(article.get("permitted_text_excerpt") or "")
    if excerpt_len < config.MIN_EXCERPT_CHARS_FOR_FULL_CONFIDENCE:
        warnings.append("limited source text (headline or short excerpt only)")
        ex.confidence_score = min(ex.confidence_score, config.HEADLINE_ONLY_MAX_CONFIDENCE)

    if not ex.is_india_related:
        warnings.append("no Indian connection stated")
    if ex.transaction_status == "unknown":
        warnings.append("deal status not stated")
    if ex.transaction_value is None:
        warnings.append("deal value undisclosed")
    if ex.transaction_type in ("pe_investment", "vc_funding") and ex.value_basis == "undetermined" and ex.transaction_value is not None:
        ex.value_basis = "investment_amount"
    return ex, warnings


# Types where there must be a named buyer/investor AND a named target. Equity offerings only need the issuer.
NEEDS_BOTH_SIDES = {"acquisition", "minority_stake", "merger", "pe_investment", "vc_funding", "joint_venture",
                    "licensing", "strategic_partnership", "divestment"}


def should_queue(ex: Extraction) -> bool:
    if not (ex.is_healthcare_related and ex.is_india_related and ex.is_transaction
            and ex.transaction_type is not None and ex.confidence_score >= config.MIN_CONFIDENCE_TO_QUEUE):
        return False
    if not ex.targets:  # a deal with no named target (or issuer) cannot be checked or linked
        return False
    if ex.transaction_type in NEEDS_BOTH_SIDES and not ex.acquirers:
        return False
    return True
