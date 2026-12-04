"""Cheap keyword filter that runs BEFORE any AI call, so free quota is not wasted."""
import re

HEALTH = re.compile(
    r"\b(pharma\w*|hospitals?|health\s?care|healthcare|healthtech|health[- ]tech|diagnostic\w*|pathology|"
    r"medical|medtech|biotech\w*|biosimilar\w*|biologic\w*|api maker|cdmo|cro|clinic\w*|drug\w*|"
    r"life sciences|telemedicine|e-pharmacy|medicine\w*|therapeutic\w*|generic\w*|formulation\w*|"
    r"fertility|oncology|dialysis|surgical|implant\w*)\b", re.I)

DEAL = re.compile(
    r"\b(acqui\w+|buy\w*|bought|stake|invest\w*|raise[sd]?|raising|funding|series [a-e]\b|seed round|"
    r"merg\w+|takeover|divest\w*|sell\w*|sold|ipo|public offering|follow-on|fpo|qip|preferential|"
    r"joint venture|\bjv\b|licen[cs]\w+|buyout|carve[- ]out|open offer|demerger|"
    r"deal|bid\w*|snaps up|picks up|backs|infuse\w*|inks|partnership)\b", re.I)

# Strong signals that it is routine news, not a deal
NOISE = re.compile(r"\b(launch(es|ed)?\s+(new\s+)?(drug|product|tablet|vaccine)|q[1-4]\s*(fy\d+)?\s*results?|"
                   r"share price target|stocks? to watch|dividend|recall)\b", re.I)


FILING_DEAL = re.compile(
    r"\b(acqui\w+|stake|merg\w+|amalgamat\w+|scheme of arrangement|demerger|divest\w*|slump sale|open offer|"
    r"preferential|qip|rights issue|offer for sale|ipo|draft red herring|drhp|joint venture|\bjv\b|"
    r"subscription agreement|share purchase|investment in|licen[cs]\w+|business transfer)\b", re.I)


def passes_prefilter(headline: str, excerpt: str = "", kind: str = "news") -> tuple[bool, str]:
    text = f"{headline} {excerpt}"
    if kind == "filing":
        # Exchange notices rarely say "pharma" in the subject line, so the health words are not required here.
        # The AI call still decides whether it is a healthcare deal.
        return (True, "ok") if FILING_DEAL.search(text) else (False, "no_deal_keywords")
    if not HEALTH.search(text):
        return False, "not_healthcare"
    if not DEAL.search(text):
        return False, "no_deal_keywords"
    if NOISE.search(headline) and not re.search(r"\b(acqui\w+|stake|merg\w+|invest\w*|funding|ipo)\b", headline, re.I):
        return False, "routine_news"
    return True, "ok"
