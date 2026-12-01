"""AI extraction. Uses Gemini free tier first, then an explicitly free OpenRouter route if configured."""
import json
import logging
import time
from typing import Callable, Optional

import requests

from backend import config
from backend.intelligence.schema import SECTORS, Extraction

log = logging.getLogger("extractor")


class QuotaExhausted(Exception):
    """Raised when the free quota is used up. The caller must queue work, never pay or discard."""


class ExtractionFailed(Exception):
    pass


PROMPT = """You extract facts about corporate transactions from a news headline and excerpt.
Return ONE JSON object and nothing else. Use ONLY facts stated in the text below.

Rules you must follow:
- Never invent a company, value, stake, date or rationale. If it is not stated, use null.
- Undisclosed amounts are null. Never use 0.
- Do not confuse company revenue or market value with deal value.
- Do not treat an announced deal as completed unless the text says it was completed.
- announcement_date is when the deal was announced, not the article date. If unclear, null.
- Dates use YYYY-MM-DD.
- transaction_value is the number as reported (for example 250 for "Rs 250 crore"). Set currency (INR, USD...) and value_unit (crore, lakh, million, billion) as reported.
- value_basis: enterprise_value, equity_value, investment_amount, consideration, or undetermined.
- is_transaction is true only for a real deal: acquisition, stake sale, merger, divestment, PE/VC investment, funding round, IPO or other equity offering, joint venture, or licensing deal with a stated commercial deal. Product launches, hospital expansions, earnings and plans are NOT transactions.
- A company announcing its OWN spending, capex, plant, capacity expansion, new facility or hiring plan is NOT a transaction, even if an amount is stated. A deal needs a counterparty that is named in the text.
- A venture or private equity FUND raising money from its own investors (a fund close or first close) is NOT a transaction, unless the text names a healthcare business that received an investment or was acquired.
- If only a headline or very short excerpt is given, set a lower confidence_score.
- sector must be one of: {sectors}, or null.
- transaction_type must be one of: acquisition, minority_stake, divestment, merger, pe_investment, vc_funding, ipo, follow_on_offer, preferential_allotment, qip, joint_venture, licensing, strategic_partnership, other.
- evidence: short phrases copied from the text that support value, stake and parties.
- transaction_summary: 1-2 factual sentences. No opinions, no valuation views.

JSON keys: is_healthcare_related, is_india_related, is_transaction, transaction_type, acquirers (list), targets (list), sellers (list), sector, sub_sector, announcement_date, agreement_date, completion_date, transaction_value, currency, value_unit, value_basis, stake_percentage, investment_amount, transaction_status (announced|pending|completed|terminated|unknown), strategic_rationale, transaction_summary, evidence (list), undisclosed_fields (list), confidence_score (0 to 1).

HEADLINE: {headline}
PUBLISHER: {publisher}
ARTICLE DATE: {date}
EXCERPT: {excerpt}
"""


def build_prompt(article: dict) -> str:
    return PROMPT.format(sectors="; ".join(SECTORS), headline=article["headline"], publisher=article.get("publisher", ""),
                         date=article.get("publication_date") or "unknown",
                         excerpt=article.get("permitted_text_excerpt") or "(none provided)")


def _gemini(prompt: str) -> str:
    if not config.GEMINI_API_KEY or not config.GEMINI_MODEL:
        raise ExtractionFailed("GEMINI_API_KEY and GEMINI_MODEL must be set")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    try:
        r = requests.post(url, json=body, headers={"x-goog-api-key": config.GEMINI_API_KEY}, timeout=45)
    except requests.RequestException as e:  # timeout, DNS, blocked network: never crash the run
        raise ExtractionFailed(f"Gemini network error: {type(e).__name__}")
    if r.status_code == 429:
        raise QuotaExhausted("Gemini rate or daily limit reached")
    if r.status_code >= 400:
        raise ExtractionFailed(f"Gemini HTTP {r.status_code}")
    try:
        return r.json()["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, ValueError) as e:
        raise ExtractionFailed(f"Unexpected Gemini response: {e}")


def _openrouter(prompt: str) -> str:
    if not config.OPENROUTER_API_KEY or not config.OPENROUTER_MODEL:
        raise QuotaExhausted("no fallback configured")
    if not config.OPENROUTER_MODEL.endswith(":free"):
        raise ExtractionFailed("OPENROUTER_MODEL must end with ':free'. Refusing to use a possibly paid model.")
    try:
        r = requests.post("https://openrouter.ai/api/v1/chat/completions",
                          headers={"Authorization": f"Bearer {config.OPENROUTER_API_KEY}"},
                          json={"model": config.OPENROUTER_MODEL, "temperature": 0,
                                "messages": [{"role": "user", "content": prompt}]}, timeout=60)
    except requests.RequestException as e:
        raise ExtractionFailed(f"OpenRouter network error: {type(e).__name__}")
    if r.status_code == 429:
        raise QuotaExhausted("OpenRouter free limit reached")
    if r.status_code >= 400:
        raise ExtractionFailed(f"OpenRouter HTTP {r.status_code}")
    return r.json()["choices"][0]["message"]["content"]


def parse_model_output(text: str) -> Extraction:
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text[4:] if text.lower().startswith("json") else text
    try:
        return Extraction.model_validate(json.loads(text))
    except Exception as e:
        raise ExtractionFailed(f"Invalid model output: {str(e)[:150]}")


class Extractor:
    """call_fn can be replaced in tests so no real API is used."""

    def __init__(self, call_fn: Optional[Callable[[str], str]] = None, fallback_fn: Optional[Callable[[str], str]] = None):
        self.call_fn = call_fn or _gemini
        self.fallback_fn = fallback_fn or (_openrouter if call_fn is None else None)
        self.model_used = config.GEMINI_MODEL or "custom"

    def extract(self, article: dict) -> tuple[Extraction, str]:
        prompt = build_prompt(article)
        delay = 5
        for attempt in range(2):
            try:
                return parse_model_output(self.call_fn(prompt)), self.model_used
            except QuotaExhausted:
                if self.fallback_fn:
                    try:
                        return parse_model_output(self.fallback_fn(prompt)), f"openrouter:{config.OPENROUTER_MODEL}"
                    except QuotaExhausted:
                        pass
                raise
            except ExtractionFailed as e:
                if attempt == 1:
                    raise
                log.warning("extraction attempt %s failed: %s", attempt + 1, e)
                time.sleep(delay if self.call_fn is _gemini else 0)
                delay *= 2
        raise ExtractionFailed("unreachable")
