-- v2: automatic publishing with trust labels, admin delete, source kinds.
ALTER TABLE transactions ADD COLUMN trust_level TEXT NOT NULL DEFAULT 'pending';
  -- pending | filing | corroborated | single_source | curated | verified
ALTER TABLE transactions ADD COLUMN auto_publish_reason TEXT;
ALTER TABLE transactions ADD COLUMN published_at TEXT;
ALTER TABLE transactions ADD COLUMN value_conflict INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN date_inferred INTEGER NOT NULL DEFAULT 0;
ALTER TABLE articles ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'news';  -- news | filing

-- Deals you already published by hand count as verified.
UPDATE transactions SET trust_level = 'verified', published_at = COALESCE(last_verified_at, updated_at)
  WHERE publication_status = 'published';

-- A permanently deleted deal leaves a marker so the pipeline never recreates it.
CREATE TABLE IF NOT EXISTS deleted_transactions (
  dedup_key TEXT PRIMARY KEY,
  title TEXT,
  reason TEXT,
  transaction_type TEXT,
  announcement_date TEXT,
  acquirers TEXT,   -- names joined with ||
  targets TEXT,
  deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_articles_collected ON articles(collection_timestamp);
CREATE INDEX IF NOT EXISTS idx_tx_trust ON transactions(publication_status, trust_level);
