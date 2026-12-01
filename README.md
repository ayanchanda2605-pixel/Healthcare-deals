# India Healthcare Deal Intelligence

Tracking Transactions. Understanding Healthcare Deal Flow.

A searchable database of publicly reported Indian healthcare transactions (M&A, PE/VC, capital markets, JVs, licensing). Python collects articles and an AI model extracts structured deal data. **Every record waits in a review queue until you approve it.** Nothing is public until then.

Cost target: Rs 0. Stack: React + Vite + TypeScript + Tailwind, Cloudflare Pages + Functions + D1, GitHub Actions, Gemini free tier.

> Free-tier limits and product names change. Check each service's pricing page before relying on them. This project was written without live access to Cloudflare or Google, so the first real deployment is where problems will show up. Send me the exact error text.

## What works and what does not (v1)

- Works: full website, API, D1 schema, review queue, Python pipeline, CSV import, tests (28 Python tests pass, build passes, API tested locally against a local D1 copy).
- Not verified live: the RSS feed URLs in `data/sources.json`, the Gemini call, the Cloudflare deployment. All need your accounts.
- Not built in v1: NSE/BSE collectors (neither has a documented public API. NSE offers official RSS feeds, a candidate for v2, once you have read the exchange terms), automated 2024 backfill (RSS feeds only hold recent items), admin web dashboard (use the review endpoint instead).
- 2024 history comes from your own verified CSV (see "Historical data").

## 1. Install tools (PowerShell)

```powershell
winget install Git.Git
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.12
```
Close and reopen PowerShell, then check: `git --version; node --version; python --version`

## 2. Set up the project

```powershell
cd C:\dev\india-healthcare-deal-intelligence
npm install
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m pytest -q
npm run build
```
If PowerShell blocks the activate script: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
Expected: `28 passed`, then a successful Vite build.

## 3. GitHub repository

Create an empty **public** repository on github.com, then:
```powershell
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/india-healthcare-deal-intelligence.git
git push -u origin main
```
Check `git status` first. `.env` must never appear in it.

## 4. Cloudflare D1 and Pages

Do not add a payment card anywhere in Cloudflare.
```powershell
npx wrangler login
npx wrangler d1 create ihdi-db
```
Copy the `database_id` it prints into `wrangler.jsonc` (replace `PASTE_YOUR_D1_DATABASE_ID_HERE`). Then:
```powershell
npx wrangler d1 migrations apply ihdi-db --remote
npx wrangler pages project create ihdi-healthcare-deals --production-branch main
```
If the project name is taken, pick another and change `name` in `wrangler.jsonc` to match.

Create the ingest secret. Use a long random value (32+ characters) and keep a copy:
```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})
npx wrangler pages secret put INGEST_SECRET --project-name ihdi-healthcare-deals
```
Deploy:
```powershell
npm run build
npx wrangler pages deploy dist --project-name ihdi-healthcare-deals
```
Check: open the printed `https://....pages.dev` URL. Overview loads with "No published transactions yet". Also open `/api/status`.
Check the D1 binding: `/api/status` must return JSON, not `{"error":"Database error"}`. If it errors, the binding or migration is missing.

## 5. Gemini (needed for the AI step)

1. Create a key at https://aistudio.google.com (no billing).
2. Read the current docs for models with a free tier and JSON output. Pick one. Names are retired often, so there is no default in the code.
3. Free-tier content may be used by Google to improve products. This project only sends public article headlines and excerpts.

## 6. GitHub Actions settings

Repo, Settings, Secrets and variables, Actions.
- Secrets: `GEMINI_API_KEY`, `INGEST_SECRET` (same value as in Cloudflare). Optional: `OPENROUTER_API_KEY`.
- Variables: `GEMINI_MODEL`, `INGEST_URL` = `https://YOUR-SITE.pages.dev/api/internal/import`. Optional: `OPENROUTER_MODEL` (must end in `:free`).

## 7. Verify news sources before enabling them

See `SOURCES.md` for extra candidate feeds and where to find deals by hand.

```powershell
python -m backend.collectors.verify_sources
```
For each feed that shows `OK`, read that site's terms. If automated reading is allowed, set `"verified": true` in `data/sources.json`. Feeds with an empty `feed` need the official RSS link from the publisher's own RSS page. Do not guess URLs. Without at least one verified source the pipeline collects nothing.

## 8. Try it without sending anything

```powershell
$env:GEMINI_API_KEY="..."; $env:GEMINI_MODEL="..."
python -m backend.pipeline --dry-run
```
Then run the "Update pipeline" workflow manually from the Actions tab. Read its logs. After that it runs every 6 hours (GitHub may delay runs).

## 9. Review queue (how deals become public)

PowerShell, using your secret:
```powershell
$h = @{ Authorization = "Bearer YOUR_SECRET" }
$u = "https://YOUR-SITE.pages.dev/api/internal/review"
(Invoke-RestMethod $u -Headers $h).data | Select transaction_id,transaction_title,transaction_value,original_currency,value_unit,stake_percentage,parties,review_notes,source_urls | Format-List
```
Open each source link and check the value, stake, parties and date. Then:
```powershell
Invoke-RestMethod $u -Method Post -Headers $h -Body '{"ids":[1,2],"action":"publish"}'
Invoke-RestMethod $u -Method Post -Headers $h -Body '{"ids":[3],"action":"reject"}'
```
`review_notes` holds validator warnings (for example "limited source text" or "sources disagree on transaction_value"). Treat every number as unchecked until you have seen it in the source.

## 10. Historical data (2024 onwards)

RSS feeds do not go back to 2024. Build a list yourself from sources you can open (company releases, exchange filings, news articles). Copy `data/deals_template.csv`, fill one row per deal with a source link, then:
```powershell
$env:INGEST_URL="https://YOUR-SITE.pages.dev/api/internal/import"; $env:INGEST_SECRET="..."
python -m backend.csv_import data\my_deals.csv --dry-run
python -m backend.csv_import data\my_deals.csv
```
Imported rows also go to the review queue. Leave value cells empty when undisclosed. Never put 0.

## Scheduled workflows

GitHub can disable scheduled workflows in public repos after 60 days with no repository activity. The monthly heartbeat tries to re-enable the pipeline but is not a guarantee. Every few weeks check Actions. If "Update pipeline" shows disabled, open it and click "Enable workflow".

## Rules built into the code

- Undisclosed values are NULL, never 0. Currency and unit stay as reported. No currency conversion.
- A value or stake the model returns that is not present in the source text is removed.
- Different reported values for one deal are recorded as conflicts, not merged.
- AI calls are capped per run and per day. If quota runs out, articles are queued and retried next run. Nothing is discarded and no paid route is used. The OpenRouter fallback refuses any model not ending in `:free`.
- Public API returns published records only. Write endpoints need the secret.

## Local development

```powershell
npx wrangler d1 migrations apply ihdi-db --local
npm run pages:dev
```
Use fictional data only. Never put test data in the remote database.

## Known limitations

- Headline and RSS excerpt give thin data. Many records will have blank values.
- The keyword prefilter can miss unusual headlines.
- Entity matching is name-based. Different companies with similar names can be wrongly grouped, and aliases are not tracked. Review company pages.
- Value filters and rankings compare raw numbers, so they are only meaningful within one currency and unit.
- No admin web page, no monthly report generator, no NSE/BSE collector yet.
