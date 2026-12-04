# Upgrade to v2

What changes: new design, deals publish by themselves under strict rules, the page refreshes itself, an editor page at `/admin` to hide, edit or delete, new filing sources (off until you enable them), hourly pipeline.

## 1. Copy the files
Unzip over your project folder, replace all. The zip does NOT contain these, so your own versions stay: `data/sources.json`, `wrangler.jsonc`, `.env`, `node_modules`, `dist`.

## 2. Install and update the database (once)
```
npm install
npx wrangler d1 migrations apply ihdi-db --remote
python -m pip install -r requirements.txt
python -m pytest -q
```
The migration marks your 2 existing published deals as "Checked by editor". It does not delete anything.

## 3. Deploy
```
npm run build
npx wrangler pages deploy dist --project-name ihdi-healthcare-deals
```
Then commit and push (or upload on GitHub) so the hourly workflow picks up the new Python code.

## 4. Use the editor
Open `/admin` on your site and paste your INGEST_SECRET. Tabs: Live, Waiting (deals that failed the auto-publish rules, with the reason), Hidden.
- Hide: removes from the public site, reversible.
- Delete: permanent. The same deal is blocked from coming back, even if reworded.
- Details: edit title, summary, value, date; see sources and the checks that were raised.

## 5. Auto-publish rules (server side)
A deal goes live only if: named target and named buyer/investor, model confidence 0.80 or more, no figure disagreement between sources, AND one of: an official filing source, 2+ different websites, or one long detailed article with confidence 0.90 or more and a stated date. Everything else waits in "Waiting".
Switches (Cloudflare Pages > Settings > Variables, then redeploy):
- `AUTO_PUBLISH=off`: nothing publishes by itself.
- `AUTO_PUBLISH_SINGLE_SOURCE=off`: one-article deals wait for a second source.
My advice: start with single-source ON for a week, watch the Waiting and Live tabs, then decide. Wrong deals on a CV site cost you more than missing deals.

## 6. More sources
`data/sources.extra.json` has candidates: three NSE official RSS feeds and Entrackr. All are off. To enable one: run `python -m backend.collectors.verify_sources`, read the site's terms, copy the entry into `data/sources.json`, set `"verified": true`. NSE may block GitHub's servers; verify_sources will show that, and if so do not try to get round it.
Not included, because I found no feed that is clearly allowed: BSE, CCI orders, SEBI. Adding them needs an official feed or data page whose terms allow automated reading.

## Limits
- Free Gemini quota still caps how many articles can be read per day. The pipeline now screens headlines in batches to stretch it.
- Nothing here can catch deals that are private or never reported.
