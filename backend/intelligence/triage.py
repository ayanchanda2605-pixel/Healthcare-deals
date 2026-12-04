"""One cheap AI call screens a batch of headlines, so full extraction runs only on likely deals.
If triage fails for any reason the caller extracts everything instead. Triage never drops a deal silently."""
import json
import logging
from typing import Callable

from backend import config

log = logging.getLogger("triage")

PROMPT = """You screen headlines for an Indian healthcare deal tracker.
Return ONE JSON object: {{"keep": [ids]}} listing the ids of headlines that may describe a real corporate
transaction (acquisition, stake sale, merger, divestment, PE/VC investment or funding round, IPO or share offering,
joint venture, licensing deal) involving a healthcare, pharma, diagnostics, medical device, biotech or health-tech
business linked to India. When unsure, KEEP it. Drop product launches, earnings, plans, expansions, opinions.

{items}
"""


def build_prompt(batch: list[dict]) -> str:
    lines = [f'{i}: {a["headline"][:200]}' for i, a in enumerate(batch)]
    return PROMPT.format(items="\n".join(lines))


def parse_keep(text: str, n: int) -> set[int]:
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text[4:] if text.lower().startswith("json") else text
    data = json.loads(text)
    keep = data["keep"]
    if not isinstance(keep, list):
        raise ValueError("keep is not a list")
    ids = {int(k) for k in keep if isinstance(k, (int, float, str)) and str(k).lstrip("-").isdigit()}
    return {i for i in ids if 0 <= i < n}


def triage(articles: list[dict], call_fn: Callable[[str], str]) -> tuple[list[dict], list[dict], int]:
    """Returns (kept, dropped, calls_used). Raises QuotaExhausted/ExtractionFailed from call_fn untouched."""
    kept: list[dict] = []
    dropped: list[dict] = []
    calls = 0
    for i in range(0, len(articles), config.TRIAGE_BATCH_SIZE):
        batch = articles[i:i + config.TRIAGE_BATCH_SIZE]
        calls += 1
        try:
            keep = parse_keep(call_fn(build_prompt(batch)), len(batch))
        except (ValueError, KeyError, TypeError) as e:  # unreadable answer: keep the whole batch
            log.warning("triage answer unreadable (%s): keeping batch", e)
            kept += batch
            continue
        for j, a in enumerate(batch):
            (kept if j in keep else dropped).append(a)
    return kept, dropped, calls
