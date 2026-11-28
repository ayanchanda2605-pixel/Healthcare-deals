# Architecture

RSS feeds (verified) -> Python collector -> keyword prefilter -> Gemini extraction -> schema validation -> business-rule validation -> deduplication -> POST /api/internal/import (secret) -> D1 `pending_review` -> you approve via /api/internal/review -> `published` -> public read API -> React site.

- `functions/`: Cloudflare Pages Functions. Public GET endpoints read `published` only. `internal/*` requires `Authorization: Bearer INGEST_SECRET`.
- `backend/`: Python pipeline. It never touches D1 directly, only the protected endpoints.
- `migrations/0001_initial.sql`: schema. Dedup uses a unique `dedup_key`. Corrections to value, stake, status, date, currency, unit and basis are written to `transaction_change_log`.
- Publication states: `pending_review`, `published`, `rejected`. The 90+ auto-publish idea from the brief is deliberately not implemented in v1.
