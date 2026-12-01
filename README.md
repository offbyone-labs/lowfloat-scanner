# Launch Scanner — Lowfloat Labs

A live table of the newest [Pons](https://ponsfamily.com/launchpad) launches on Robinhood Chain. Each launch is scored 0–100, copycats (same name as an earlier launch) are flagged in red, and clicking a row opens the launch on Pons.

- Site: https://scanner.quintelagent.com (fallback: https://lowfloat-scanner.pages.dev)
- Feed API (Worker): https://scanner-api.quintelagent.com/launches
- Docs page: https://scanner.quintelagent.com/docs

## Layout

```
scanner/
  site/            static site (Cloudflare Pages project "lowfloat-scanner")
    index.html     shared layout + the scanner
    docs.html      data source, score formula, copycat rules
    app.js         fetch, render, filters, sort, clocks, CA strip
    score.js       pure scoring + copycat logic (browser + node)
    config.js      ticker, contract address, links, API URL  ← launch-day edits go here
    styles.css
    _headers       security headers / CSP
    favicon.svg
  worker/          Cloudflare Worker "lowfloat-scanner-api" (CORS proxy + 45s cache)
  tests/           node --test unit tests for score.js
```

## Data

`GET https://ponsfamily.com/api/launches?sort=newest` (paginated with `&cursor=<nextCursor>`). The Pons API sends no CORS headers, so the Worker fetches 5 pages (~200 launches), trims fields, and caches the JSON for 45 seconds. The page polls every 45 seconds. No API keys are involved.

## Score (0–100)

| Check | Points |
|---|---|
| Website: own domain / borrowed (shortener, social, terminal, big brand) / none | 20 / 5 / 0 |
| X: profile / post or other link / none | 20 / 10 / 0 |
| Creator tax: 0% / ≤2% / ≤3% / >3% | 15 / 10 / 5 / 0 |
| Original (not a copycat) | 20 |
| Early activity: log-scaled trades (cap 200) + volume (cap $10k) | 0–25 |

Copycat = normalized name (lowercase, a–z0–9 only) matches an earlier launch in the loaded window. The earliest one counts as the original.

## Develop

```bash
node --test tests/
```

```bash
python3 -m http.server 8742 --directory site
```

```bash
cd worker && npx wrangler dev
```

## Deploy

```bash
cd worker && npx wrangler deploy
```

```bash
npx wrangler pages deploy site --project-name lowfloat-scanner --branch main --commit-dirty=true
```

## Launch morning

1. In `site/config.js` set `ca: "0x…"` and `ponsUrl: "https://ponsfamily.com/launchpad/0x…"`.
2. Optional: set `LINKS.github` / `LINKS.x` (links stay hidden while null).
3. Redeploy with the Pages command above and check that the CA strip shows Copy CA / Buy on Pons / Explorer.

Not financial advice. Experimental software.
