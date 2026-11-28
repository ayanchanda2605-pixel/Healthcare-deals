"""FICTIONAL test data only. Never sent to production. All companies below are invented."""
import json


def art(headline, excerpt="", url=None, pub="2026-11-10", publisher="Test Wire"):
    url = url or f"https://example.test/{abs(hash(headline)) % 10**8}"
    return {"headline": headline, "publisher": publisher, "canonical_url": url, "original_url": url,
            "publication_date": pub, "permitted_text_excerpt": excerpt, "content_hash": url, "processing_status": "pending"}


def model(**kw):
    base = dict(is_healthcare_related=True, is_india_related=True, is_transaction=True, transaction_type="acquisition",
                acquirers=[], targets=[], sellers=[], sector="Diagnostics", sub_sector=None, announcement_date="2026-11-10",
                agreement_date=None, completion_date=None, transaction_value=None, currency=None, value_unit=None,
                value_basis="undetermined", stake_percentage=None, investment_amount=None, transaction_status="announced",
                strategic_rationale=None, transaction_summary="Synthetic summary.", evidence=[], undisclosed_fields=[],
                confidence_score=0.92)
    base.update(kw)
    return json.dumps(base)


LONG = " ".join(["Synthetic filler sentence about the deal and company background."] * 6)  # >200 chars

ACQ = art("Kestrel Capital acquires 60% of Zenvia Diagnostics for Rs 250 crore", LONG)
ACQ_JSON = model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], transaction_value=250, currency="INR",
                 value_unit="crore", stake_percentage=60, transaction_type="acquisition")
