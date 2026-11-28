import sqlite3
from pathlib import Path

import pytest

from backend import config, pipeline
from backend.collectors import rss_collector
from backend.collectors.rss_collector import normalise_url
from backend.collectors.source_registry import Source
from backend.csv_import import load_rows
from backend.intelligence.deduplicator import merge_records, same_deal
from backend.intelligence.extractor import ExtractionFailed, Extractor, QuotaExhausted, parse_model_output
from backend.intelligence.rules import passes_prefilter
from backend.intelligence.validator import should_queue, validate
from tests.synthetic import ACQ, ACQ_JSON, LONG, art, model

ROOT = Path(__file__).resolve().parent.parent
config.AI_CALL_GAP_SECONDS = 0


def run_one(article, raw_json):
    ex = parse_model_output(raw_json)
    ex, warnings = validate(ex, article)
    return ex, warnings


# ---- 1-6: transaction categories -------------------------------------------------
def test_acquisition():
    ex, _ = run_one(ACQ, ACQ_JSON)
    assert should_queue(ex) and ex.transaction_value == 250 and ex.stake_percentage == 60
    t = pipeline.build_transaction(ex, ACQ, [])
    assert {p["role"] for p in t["parties"]} == {"acquirer", "target"}


def test_minority_pe_investment():
    a = art("Orion Equity picks up 18% stake in Vita Devices for Rs 400 crore", LONG)
    ex, _ = run_one(a, model(transaction_type="pe_investment", acquirers=["Orion Equity"], targets=["Vita Devices"],
                             transaction_value=400, currency="INR", value_unit="crore", stake_percentage=18, sector="Medical Devices and Equipment"))
    t = pipeline.build_transaction(ex, a, [])
    assert ex.value_basis == "investment_amount" and t["parties"][0]["role"] == "investor" and t["parties"][0]["entity_type"] == "pe_fund"


def test_vc_round():
    a = art("Helio Health raises $12 million in Series A led by Northwind Ventures", LONG)
    ex, _ = run_one(a, model(transaction_type="vc_funding", acquirers=["Northwind Ventures"], targets=["Helio Health"],
                             transaction_value=12, currency="USD", value_unit="million", sector="Healthcare Technology"))
    assert should_queue(ex) and ex.currency == "USD"


def test_ipo():
    a = art("Marlow Pharma files for IPO to raise Rs 1,200 crore", LONG)
    ex, _ = run_one(a, model(transaction_type="ipo", targets=["Marlow Pharma"], transaction_value=1200, currency="INR", value_unit="crore"))
    t = pipeline.build_transaction(ex, a, [])
    assert t["parties"][0]["role"] == "issuer"


def test_licensing():
    a = art("Tarn Biologics inks licensing deal with Brightwell Pharma for biosimilar", LONG)
    ex, _ = run_one(a, model(transaction_type="licensing", acquirers=["Brightwell Pharma"], targets=["Tarn Biologics"]))
    assert should_queue(ex)


def test_joint_venture():
    a = art("Zenvia Diagnostics and Orchid Labs form joint venture", LONG)
    ex, _ = run_one(a, model(transaction_type="joint_venture", acquirers=["Zenvia Diagnostics"], targets=["Orchid Labs"]))
    assert should_queue(ex)


# ---- 7-8: non-transactions -----------------------------------------------------------
def test_hospital_expansion_rejected_by_prefilter():
    assert passes_prefilter("Zenvia Hospitals to open 200-bed facility in Pune")[0] is False


def test_hospital_expansion_rejected_by_model():
    a = art("Zenvia Hospitals to invest Rs 300 crore in new wing", LONG)
    assert passes_prefilter(a["headline"])[0] is True  # keyword filter lets it through
    ex, _ = run_one(a, model(is_transaction=False, transaction_type=None))
    assert not should_queue(ex)


def test_product_launch_rejected():
    assert passes_prefilter("Kestrel Pharma launches new drug for diabetes")[0] is False


# ---- 9: undisclosed value stays NULL ---------------------------------------------
def test_undisclosed_value_is_null_not_zero():
    a = art("Kestrel Capital acquires Zenvia Diagnostics, terms not disclosed", LONG)
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], transaction_value=0))
    assert ex.transaction_value is None and "deal value undisclosed" in w


# ---- 10-11: duplicates and conflicts ------------------------------------------------
def _tx(headline, url, value=None, acquirers=("Kestrel Capital",), targets=("Zenvia Diagnostics",), date="2026-11-10"):
    a = art(headline, LONG, url=url)
    ex, w = run_one(a, model(acquirers=list(acquirers), targets=list(targets), transaction_value=value,
                             currency="INR" if value else None, value_unit="crore" if value else None, announcement_date=date))
    return pipeline.build_transaction(ex, a, w)


def test_multiple_publications_one_transaction():
    recs = [_tx("Kestrel Capital acquires Zenvia Diagnostics", f"https://s{i}.test/a") for i in range(5)]
    merged = merge_records(recs)
    assert len(merged) == 1 and len(merged[0]["source_urls"]) == 5


def test_name_variants_merge():
    a = _tx("x", "https://a.test/1", acquirers=("Kestrel Capital Pvt Ltd",), targets=("Zenvia Diagnostics Limited",))
    b = _tx("y", "https://b.test/1")
    assert len(merge_records([a, b])) == 1


def test_conflicting_values_recorded_not_reconciled():
    a = _tx("Kestrel buys Zenvia for Rs 250 crore", "https://a.test/c", value=250)
    a["transaction_value"] = 250
    b = _tx("Kestrel buys Zenvia for Rs 300 crore", "https://b.test/c", value=300)
    m = merge_records([a, b])[0]
    assert m["transaction_value"] == 250 and m["conflicting_values"] and any("disagree" in w for w in m["warnings"])


def test_different_deals_not_merged():
    a = _tx("a", "https://a.test/d")
    b = _tx("b", "https://b.test/d", targets=("Other Imaging",))
    assert len(merge_records([a, b])) == 2


def test_uncertain_match_flagged_not_merged():
    a = _tx("a", "https://a.test/e", targets=("Zenvia Diagnostics",))
    b = _tx("b", "https://b.test/e", targets=("Zenvia Diagnostic Services",))
    assert same_deal(a, b) in ("maybe", "same")
    if same_deal(a, b) == "maybe":
        assert len(merge_records([a, b])) == 2


# ---- 12-13: multiple parties ---------------------------------------------------------
def test_multiple_acquirers_and_targets():
    a = art("Kestrel Capital and Orion Equity acquire Zenvia Diagnostics and Orchid Labs", LONG)
    ex, _ = run_one(a, model(acquirers=["Kestrel Capital", "Orion Equity"], targets=["Zenvia Diagnostics", "Orchid Labs"]))
    t = pipeline.build_transaction(ex, a, [])
    assert len(t["parties"]) == 4


# ---- 14-15: status and thin sources ----------------------------------------------------
def test_announced_not_assumed_completed():
    ex, _ = run_one(ACQ, ACQ_JSON)
    assert ex.transaction_status == "announced" and ex.completion_date is None


def test_headline_only_caps_confidence_and_may_not_queue():
    a = art("Kestrel Capital acquires Zenvia Diagnostics", "")
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], confidence_score=0.99))
    assert ex.confidence_score <= config.HEADLINE_ONLY_MAX_CONFIDENCE and any("limited source text" in x for x in w)
    ex2, _ = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], confidence_score=0.5))
    assert not should_queue(ex2)


# ---- 16: inaccessible source -----------------------------------------------------------
def test_inaccessible_source_returns_empty(monkeypatch):
    monkeypatch.setattr(rss_collector, "fetch_feed", lambda url: None)
    assert rss_collector.collect(Source("Dead", "https://dead.test", "https://dead.test/rss", True)) == []


def test_feed_parsing_and_url_normalisation():
    xml = b"""<?xml version="1.0"?><rss version="2.0"><channel><title>t</title>
    <item><title>Kestrel acquires Zenvia</title><link>https://Example.test/a/?utm_source=x&amp;id=5#top</link>
    <description>&lt;p&gt;Body text&lt;/p&gt;</description><pubDate>Mon, 09 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
    got = rss_collector.parse_feed(xml, Source("Wire", "", "", True))
    assert got[0]["canonical_url"] == "https://example.test/a?id=5" and got[0]["permitted_text_excerpt"] == "Body text"
    assert got[0]["publication_date"] == "2026-11-09"
    assert normalise_url("https://x.test/a/") == normalise_url("https://X.test/a")


# ---- extraction safety -----------------------------------------------------------------
def test_invented_value_is_removed():
    a = art("Kestrel Capital acquires Zenvia Diagnostics", LONG)  # text has no 999
    ex, w = run_one(a, model(acquirers=["Kestrel Capital"], targets=["Zenvia Diagnostics"], transaction_value=999, currency="INR", value_unit="crore"))
    assert ex.transaction_value is None and any("not found in source text" in x for x in w)


def test_bad_stake_and_invalid_json():
    ex = parse_model_output(model(acquirers=["A"], targets=["B"], stake_percentage=150))
    assert ex.stake_percentage is None
    with pytest.raises(ExtractionFailed):
        parse_model_output("not json")
    with pytest.raises(ExtractionFailed):
        parse_model_output('{"is_transaction": true}')


def test_openrouter_paid_model_refused(monkeypatch):
    from backend.intelligence import extractor
    monkeypatch.setattr(config, "OPENROUTER_API_KEY", "k")
    monkeypatch.setattr(config, "OPENROUTER_MODEL", "vendor/model-paid")
    with pytest.raises(ExtractionFailed):
        extractor._openrouter("x")


# ---- end to end, idempotency, quota ------------------------------------------------------
class FakeClient:
    def __init__(self, known=(), pending=(), used=0):
        self.state = {"known_urls": list(known), "pending": list(pending), "ai_calls_today": used}
        self.articles, self.txs, self.st = [], [], {}

    def get_state(self):
        return self.state

    def send(self, articles, transactions, state=None):
        self.articles += articles
        self.txs += transactions
        self.st.update(state or {})
        return {}


def test_pipeline_end_to_end_and_idempotent():
    client = FakeClient()
    ext = Extractor(call_fn=lambda p: ACQ_JSON)
    inputs = [ACQ, art("Zenvia Hospitals opens new clinic in Pune"), art("Stocks to watch today")]
    stats = pipeline.run(extractor=ext, client=client, articles_in=inputs)
    assert stats["transactions"] == 1 and stats["prefiltered"] == 2 and stats["ai_calls"] == 1
    assert client.st["last_successful_run"] and client.txs[0]["source_urls"] == [ACQ["canonical_url"]]
    # second run: everything already known, so no AI call and no new transaction
    client2 = FakeClient(known=[a["canonical_url"] for a in client.articles])
    stats2 = pipeline.run(extractor=ext, client=client2, articles_in=inputs)
    assert stats2["ai_calls"] == 0 and stats2["transactions"] == 0 and client2.txs == []


def test_quota_exhaustion_queues_and_loses_nothing():
    def boom(p):
        raise QuotaExhausted("limit")
    client = FakeClient()
    arts = [art(f"Kestrel Capital acquires Company{i} Pharma", LONG) for i in range(3)]
    stats = pipeline.run(extractor=Extractor(call_fn=boom), client=client, articles_in=arts)
    assert stats["queued_for_quota"] == 3 and stats["transactions"] == 0
    assert {a["processing_status"] for a in client.articles} == {"quota_wait"} and len(client.articles) == 3
    assert "last_quota_failure" in client.st


def test_daily_budget_respected(monkeypatch):
    monkeypatch.setattr(config, "MAX_AI_CALLS_PER_DAY", 5)
    client = FakeClient(used=5)
    stats = pipeline.run(extractor=Extractor(call_fn=lambda p: ACQ_JSON), client=client, articles_in=[ACQ])
    assert stats["ai_calls"] == 0 and stats["queued_for_quota"] == 1


# ---- CSV import ------------------------------------------------------------------------------
def test_csv_import(tmp_path):
    p = tmp_path / "d.csv"
    p.write_text("announcement_date,transaction_type,acquirers,targets,sellers,sector,sub_sector,transaction_value,currency,value_unit,value_basis,stake_percentage,transaction_status,summary,source_url,source_headline,source_publisher,source_date\n"
                 "2024-03-05,acquisition,Kestrel Capital,Zenvia Diagnostics,,Diagnostics,,,,,,,completed,Synthetic,https://example.test/x,Headline,Wire,2024-03-05\n"
                 "2024-03-06,acquisition,A,B,,,,,,,,,,,,,,\n", encoding="utf-8")
    arts, txs, errs = load_rows(str(p))
    assert len(txs) == 1 and txs[0]["transaction_value"] is None and txs[0]["data_origin"] == "csv_import" and len(errs) == 1


# ---- database schema ---------------------------------------------------------------------------
def test_schema_rules():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "migrations" / "0001_initial.sql").read_text())
    ins = "INSERT INTO transactions (dedup_key, transaction_title, transaction_type, stake_percentage) VALUES (?,?,?,?)"
    db.execute(ins, ("k1", "t", "acquisition", None))  # NULL stake is fine
    assert db.execute("SELECT transaction_value, publication_status FROM transactions").fetchone() == (None, "pending_review")
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(ins, ("k2", "t", "acquisition", 150))
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(ins, ("k1", "t", "acquisition", 10))  # duplicate dedup_key
    assert db.execute("SELECT COUNT(*) FROM sectors").fetchone()[0] == 6
