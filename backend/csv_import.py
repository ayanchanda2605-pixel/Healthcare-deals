"""Import deals you verified by hand (for 2024 history). Rows go to the review queue, never straight to public.
Run:  python -m backend.csv_import data/my_deals.csv [--dry-run]
"""
import argparse
import csv
import hashlib
import sys

from backend.collectors.rss_collector import normalise_url
from backend.database.ingest_client import IngestClient
from backend.intelligence.deduplicator import merge_records
from backend.intelligence.schema import Extraction
from backend.pipeline import build_transaction

COLUMNS = ["announcement_date", "transaction_type", "acquirers", "targets", "sellers", "sector", "sub_sector",
           "transaction_value", "currency", "value_unit", "value_basis", "stake_percentage", "transaction_status",
           "summary", "source_url", "source_headline", "source_publisher", "source_date"]


def _split(v: str) -> list[str]:
    return [x.strip() for x in (v or "").split(";") if x.strip()]


def _num(v: str):
    v = (v or "").strip().replace(",", "")
    return float(v) if v else None


def load_rows(path: str) -> tuple[list[dict], list[dict], list[str]]:
    articles, txs, errors = {}, [], []
    with open(path, newline="", encoding="utf-8-sig") as f:
        for n, row in enumerate(csv.DictReader(f), start=2):
            try:
                url = (row.get("source_url") or "").strip()
                if not url.startswith("http"):
                    raise ValueError("source_url is required")
                ex = Extraction(
                    is_healthcare_related=True, is_india_related=True, is_transaction=True,
                    transaction_type=(row.get("transaction_type") or "").strip() or None,
                    acquirers=_split(row["acquirers"]), targets=_split(row["targets"]), sellers=_split(row.get("sellers", "")),
                    sector=(row.get("sector") or "").strip() or None, sub_sector=(row.get("sub_sector") or "").strip() or None,
                    announcement_date=(row.get("announcement_date") or "").strip() or None,
                    transaction_value=_num(row.get("transaction_value", "")), currency=(row.get("currency") or "").strip() or None,
                    value_unit=(row.get("value_unit") or "").strip() or None,
                    value_basis=(row.get("value_basis") or "undetermined").strip() or "undetermined",
                    stake_percentage=_num(row.get("stake_percentage", "")),
                    transaction_status=(row.get("transaction_status") or "unknown").strip() or "unknown",
                    transaction_summary=(row.get("summary") or "").strip() or None, confidence_score=1.0)
                if not ex.announcement_date:
                    raise ValueError("announcement_date must be YYYY-MM-DD")
                if ex.transaction_type is None:
                    raise ValueError("transaction_type is required")
                canon = normalise_url(url)
                headline = (row.get("source_headline") or "").strip() or f"Source for row {n}"
                art = {"headline": headline, "publisher": (row.get("source_publisher") or "Manual source").strip(),
                       "canonical_url": canon, "original_url": url, "publication_date": (row.get("source_date") or "").strip() or None,
                       "permitted_text_excerpt": "", "content_hash": hashlib.sha256(canon.encode()).hexdigest(),
                       "processing_status": "processed", "model_used": "manual"}
                articles[canon] = art
                tx = build_transaction(ex, art, [])
                tx["data_origin"] = "csv_import"
                txs.append(tx)
            except Exception as e:
                errors.append(f"row {n}: {str(e)[:200]}")
    return list(articles.values()), merge_records(txs), errors


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("csv_file")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    arts, txs, errs = load_rows(args.csv_file)
    for e in errs:
        print("SKIPPED", e)
    print(f"{len(txs)} valid transactions, {len(errs)} skipped rows")
    if not args.dry_run and txs:
        c = IngestClient()
        c.send(arts, [])
        for i in range(0, len(txs), 40):
            print(c.send([], txs[i:i + 40]))
    sys.exit(1 if errs and not txs else 0)
