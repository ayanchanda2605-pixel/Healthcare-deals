# Where deals come from

Nothing here is verified by the code. Check each site's terms yourself before enabling a feed.

## Candidate feeds (add to data/sources.json, test with verify_sources)

Add these two objects inside the "sources" list, then run `python -m backend.collectors.verify_sources`.

```json
{"name": "Inc42", "site": "https://inc42.com", "feed": "https://inc42.com/feed/", "verified": false},
{"name": "Express Pharma", "site": "https://www.expresspharma.in", "feed": "https://www.expresspharma.in/feed/", "verified": false}
```
Set `"verified": true` only if the feed prints OK and the site's terms allow automated reading.

Inc42 is general startup news. Express Pharma is a pharma trade publication (feed address taken from a third-party directory, not checked by the author).

## Not yet built (needs your terms check and a feed address from the site itself)
- NSE: the exchange publishes RSS feeds (reported by a third-party article). Announcement items lack a company symbol and the announcements feed reportedly holds only the current day.
- BSE: a third-party listing shows RSS feeds. Not verified.
- Competition Commission of India: publishes merger (combination) approval orders as PDFs on cci.gov.in. No feed found. Useful for M&A history.

## Finding deals by hand (for the 2024 CSV)
1. CCI combination orders: search cci.gov.in for approvals involving pharma, hospital, diagnostics or device companies.
2. NSE and BSE corporate announcements pages: search by company name for acquisitions, stake sales, fundraisings and open offers.
3. Company investor-relations pages and press releases for listed healthcare companies.
4. Funding round reports and weekly funding roundups from startup news sites.
5. For every deal, open the source and copy the numbers exactly. Leave value cells empty when undisclosed. Add one source link per row in data/deals_template.csv.
