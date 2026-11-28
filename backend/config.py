"""Settings come from environment variables. Nothing secret lives in the code."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES_FILE = ROOT / "data" / "sources.json"

USER_AGENT = "IndiaHealthcareDealIntelligence/1.0 (research project; RSS reader)"
HTTP_TIMEOUT = 20
MAX_RETRIES = 3

# Cap on free-tier AI calls. The pipeline stops and queues the rest when this is reached.
MAX_AI_CALLS_PER_RUN = int(os.getenv("MAX_AI_CALLS_PER_RUN", "40"))
MAX_AI_CALLS_PER_DAY = int(os.getenv("MAX_AI_CALLS_PER_DAY", "200"))
AI_CALL_GAP_SECONDS = float(os.getenv("AI_CALL_GAP_SECONDS", "6"))  # stay under per-minute limits

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "")  # no default on purpose: model names get retired
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "")  # must end with ":free"

INGEST_URL = os.getenv("INGEST_URL", "")
INGEST_SECRET = os.getenv("INGEST_SECRET", "")

# Publication guidance. Everything still goes to the human review queue in v1.
MIN_CONFIDENCE_TO_QUEUE = 0.70
HEADLINE_ONLY_MAX_CONFIDENCE = 0.85
MIN_EXCERPT_CHARS_FOR_FULL_CONFIDENCE = 200
