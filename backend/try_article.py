"""Test the AI step on one article you type in. Nothing is sent anywhere.
Example:
  python -m backend.try_article "Kestrel Capital acquires 60% of Zenvia Diagnostics for Rs 250 crore" "Kestrel Capital said on Monday it will buy a 60 percent stake in Zenvia Diagnostics for Rs 250 crore. The deal is subject to regulatory approvals."
Use FICTIONAL companies for tests, or a real public headline you copy from a news site.
"""
import json
import sys

from backend.intelligence.extractor import Extractor
from backend.intelligence.validator import should_queue, validate

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    article = {"headline": sys.argv[1], "publisher": "Manual test", "publication_date": None,
               "permitted_text_excerpt": sys.argv[2] if len(sys.argv) > 2 else "", "canonical_url": "https://example.test/manual"}
    ex, model = Extractor().extract(article)
    ex, warnings = validate(ex, article)
    print("model:", model)
    print(json.dumps(ex.model_dump(), indent=2))
    print("warnings:", warnings)
    print("WOULD GO TO REVIEW QUEUE:", should_queue(ex))
