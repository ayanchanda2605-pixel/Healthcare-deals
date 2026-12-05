# Upgrade to v3 (visual redesign)

Frontend redesign on top of v2. No database change and no pipeline change.

## What changed
- Midnight navy identity, Instrument Sans headings, IBM Plex Sans body, tabular figures for money.
- Cinematic hero, animated counters, scroll reveals, charts that animate when they scroll into view, loading skeletons, page transitions, sticky nav with a Sectors dropdown and a mobile menu. Reduced-motion setting is respected.
- Sector tiles link to the filtered deals list. Company pages show counterparties.
- Two read-only additions to existing endpoints: `/api/analytics` now also returns counts of investors and companies; `/api/companies/<slug>` also returns counterparties.

## Apply
1. Unzip over the project folder. It must land in the folder that has `package.json`. The zip has NO wrapper folder.
2. In that folder:
```
npm install
npm run build
npx wrangler pages deploy dist --project-name ihdi-healthcare-deals
git add .
git commit -m "v3 redesign"
git push
```
3. Open the site. First check: the home page hero, the Sectors dropdown, and one deal page.

All numbers on the home page come from your database. Nothing is hard-coded.
