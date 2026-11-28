-- India Healthcare Deal Intelligence: initial schema (Cloudflare D1 / SQLite)
-- Rules: undisclosed amounts are NULL, never 0. Original currency and unit are kept.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sectors (
  sector_id INTEGER PRIMARY KEY AUTOINCREMENT,
  sector_name TEXT NOT NULL UNIQUE,
  parent_sector_id INTEGER REFERENCES sectors(sector_id),
  description TEXT,
  active_status INTEGER NOT NULL DEFAULT 1
);

INSERT OR IGNORE INTO sectors (sector_name, description) VALUES
  ('Pharmaceuticals', 'Branded and generic pharma, APIs, CDMO, CRO, distribution'),
  ('Hospitals and Healthcare Services', 'Hospitals, clinics, home care, elder care'),
  ('Diagnostics', 'Labs, pathology, imaging, diagnostic technology'),
  ('Medical Devices and Equipment', 'Devices, surgical and hospital equipment, implants'),
  ('Biotechnology and Life Sciences', 'Biotech, biologics, biosimilars, drug discovery'),
  ('Healthcare Technology', 'Digital health, telemedicine, healthcare SaaS, digital pharmacy');

CREATE TABLE IF NOT EXISTS entities (
  entity_id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_name TEXT NOT NULL,
  normalised_name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL DEFAULT 'company'
    CHECK (entity_type IN ('company','pe_fund','vc_fund','strategic_investor','corporate_acquirer','other')),
  alternative_names TEXT,            -- JSON array
  website TEXT,
  headquarters TEXT,
  country TEXT,
  primary_sector TEXT,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(entity_type);

CREATE TABLE IF NOT EXISTS articles (
  article_id INTEGER PRIMARY KEY AUTOINCREMENT,
  headline TEXT NOT NULL,
  publisher TEXT NOT NULL,
  canonical_url TEXT NOT NULL UNIQUE,
  original_url TEXT,
  publication_date TEXT,
  collection_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  permitted_text_excerpt TEXT,       -- short excerpt only, never full text
  content_hash TEXT NOT NULL,
  article_language TEXT DEFAULT 'en',
  healthcare_relevance REAL,
  transaction_relevance REAL,
  processing_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (processing_status IN ('pending','rejected','processed','failed','quota_wait')),
  model_used TEXT,
  extraction_confidence REAL,
  processing_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(processing_status);
CREATE INDEX IF NOT EXISTS idx_articles_hash ON articles(content_hash);

CREATE TABLE IF NOT EXISTS transactions (
  transaction_id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedup_key TEXT NOT NULL UNIQUE,    -- normalised acquirer|target|type|month, for idempotent writes
  transaction_title TEXT NOT NULL,
  transaction_type TEXT NOT NULL
    CHECK (transaction_type IN ('acquisition','minority_stake','divestment','merger','pe_investment',
      'vc_funding','ipo','follow_on_offer','preferential_allotment','qip','joint_venture',
      'licensing','strategic_partnership','other')),
  announcement_date TEXT,
  agreement_date TEXT,
  completion_date TEXT,
  transaction_status TEXT NOT NULL DEFAULT 'announced'
    CHECK (transaction_status IN ('announced','pending','completed','terminated','unknown')),
  primary_sector TEXT,
  sub_sector TEXT,
  transaction_value REAL,            -- NULL = undisclosed. Never 0 for undisclosed.
  original_currency TEXT,
  value_unit TEXT,                   -- as reported: crore, lakh, million, billion
  value_basis TEXT NOT NULL DEFAULT 'undetermined'
    CHECK (value_basis IN ('enterprise_value','equity_value','investment_amount','consideration','undetermined')),
  stake_percentage REAL CHECK (stake_percentage IS NULL OR (stake_percentage >= 0 AND stake_percentage <= 100)),
  investment_amount REAL,
  strategic_rationale TEXT,
  transaction_summary TEXT,
  confidence_score REAL,
  corroboration_count INTEGER NOT NULL DEFAULT 1,
  conflicting_values TEXT,           -- JSON, conflicts are recorded not reconciled
  review_notes TEXT,                 -- validator warnings shown to the reviewer
  publication_status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (publication_status IN ('pending_review','published','rejected','source')),
  data_origin TEXT NOT NULL DEFAULT 'pipeline'
    CHECK (data_origin IN ('pipeline','csv_import','manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_verified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tx_pub_date ON transactions(publication_status, announcement_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_sector ON transactions(primary_sector);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(transaction_type);

CREATE TABLE IF NOT EXISTS transaction_parties (
  transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  entity_id INTEGER NOT NULL REFERENCES entities(entity_id),
  party_role TEXT NOT NULL
    CHECK (party_role IN ('acquirer','target','investor','seller','issuer','jv_partner','other')),
  stake_percentage REAL,
  investment_amount REAL,
  notes TEXT,
  PRIMARY KEY (transaction_id, entity_id, party_role)
);
CREATE INDEX IF NOT EXISTS idx_parties_entity ON transaction_parties(entity_id);

CREATE TABLE IF NOT EXISTS transaction_sources (
  transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(article_id),
  source_role TEXT NOT NULL DEFAULT 'primary' CHECK (source_role IN ('primary','corroborating')),
  linked_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (transaction_id, article_id)
);

CREATE TABLE IF NOT EXISTS processing_logs (
  processing_id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER REFERENCES articles(article_id),
  pipeline_stage TEXT NOT NULL,
  model_used TEXT,
  status TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  execution_ms INTEGER,
  processed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS source_registry (
  source_id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_name TEXT NOT NULL UNIQUE,
  source_url TEXT NOT NULL,
  collection_method TEXT NOT NULL,
  feed_endpoint TEXT,
  active_status INTEGER NOT NULL DEFAULT 1,
  last_success TEXT,
  last_failure TEXT,
  collection_frequency TEXT DEFAULT '6h'
);

CREATE TABLE IF NOT EXISTS ingestion_state (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transaction_change_log (
  change_id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by TEXT NOT NULL DEFAULT 'pipeline',
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_changelog_tx ON transaction_change_log(transaction_id);
