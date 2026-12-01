# STATUS — Launch Scanner (Product 1)

Last checked: 2026-12-01 ~04:50 UTC

## Launch
- $SCAN launched on Pons 2026-12-01 15:56 UTC. CA `0xbf9230ec1ce1ea08d10b28995fabde8f77ee976e`, creator fee 3%. Pons: https://ponsfamily.com/launchpad/0xbf9230ec1ce1ea08d10b28995fabde8f77ee976e

## URLs
- Site: **https://scanner.quintelagent.com** (HTTPS, Cloudflare Pages project `lowfloat-scanner`; fallback https://lowfloat-scanner.pages.dev)
- Docs: https://scanner.quintelagent.com/docs
- Feed API: https://scanner-api.quintelagent.com/launches (Worker `lowfloat-scanner-api`)

## What works (real data, no sample data anywhere)
- Live feed of the ~200 newest Pons launches. The Worker pulls 5 API pages and caches them for 45s; the page polls every 45s.
- 0–100 score per launch with a per-row breakdown ("Why N" / arrow button): website (own / borrowed / none), X (profile / post / none), creator tax tiers, original vs copycat, log-scaled trades + volume.
- COPYCAT flag in red: normalized name matches an earlier launch in the window. Breakdown links to the first launch.
- LIVE badge (trade in the last 5 min), NEW badge (appeared after you opened the page), GRAD badge.
- Filters: search, min score, hide copycats, live only. Sort by age, score, tax, trades, volume, MCap (click a header twice to flip). Filters are remembered per browser.
- A row or name click opens `https://ponsfamily.com/launchpad/<address>`.
- Live bar: UTC clock, "Updated Xs ago" (real data age), next-refresh countdown, feed state.
- Stats row computed from the loaded feed (launches scanned, copycat %, own site + X profile %, median score). Hidden until real data loads.
- CA strip: `ca: null` shows "launching today on Pons" and hides Copy/Buy/Explorer. Tested locally with a real address: Copy CA (clipboard), Buy on Pons, Explorer (robin.etherscan.io) all work.
- Shared layout order: top bar → CA strip → live bar → hero + product → how it works → stats → status (Live now / Planned) → footer.
- Security: every API string is HTML-escaped, only http(s) URLs are linked, strict CSP (`script-src 'self'`, no inline styles), no secrets (none are needed).

## What's sample
- Nothing. If the feed is down the page says "Feed unavailable" and retries. It never shows invented rows.

## QA checklist
- [x] Main feature works with real data
- [x] No console errors (fresh tab, deployed site, / and /docs)
- [x] Works in Chrome desktop + phone widths (320, 375, 800, 1000, 1240px; no horizontal scroll)
- [ ] **Safari not tested.** I can't drive Safari from here. The CSS avoids known Safari traps, but please open the URL on an iPhone once.
- [x] CA strip tested with `ca: null` (deployed) and a real CA (local copy)
- [x] Links: Docs works. GitHub/X are hidden until set (see below), so there are no dead links.
- [x] Nothing on the page claims more than the product does (hero says "refreshed every 45 seconds"; planned items are labeled "Planned (not built yet)")
- [x] HTTPS
- [x] Contrast: every text/background pair is ≥ 5.3:1 (muted gray 6.9:1, red 6.5:1, amber 11.3:1)
- [x] Unit tests: `node --test tests/` → 10/10 pass
- [x] Independent 4-reviewer + skeptic review: 18 findings confirmed and fixed (partial-feed NEW mislabel, focus loss on refresh, CSP unsafe-inline, Worker total deadline, 721–900px table clipping, 320px top bar, placeholder contrast, hero overclaim, docs rounding note, a11y semantics)

## Needs the owner (launch day)
1. **Launch morning:** in `site/config.js` set `ca` and `ponsUrl` (`https://ponsfamily.com/launchpad/<ca>`), then run:
   `./deploy.sh` (from the scanner folder). Always use this, not a plain `wrangler pages deploy`: quintelagent.com tells browsers to cache JS for 4 hours, and the script gives every file a fresh `?v=` URL so the new CA shows up immediately.
2. **GitHub + X links:** both set (repo made public at launch, 2026-12-01).
3. **Ticker:** placeholder `SCAN`. Change `COIN.ticker` if you pick another.
4. **Custom domain** (optional): add `scanner.<domain>` in Cloudflare Pages once [DOMAIN] is decided.

## Known issues / limits
- quintelagent.com's zone sets a 4-hour browser cache on JS/CSS. Handled by `deploy.sh` (content-hashed URLs), by `cache: "no-store"` on the feed fetch, and by the Worker resetting Cache-Control on cache hits. A plain `wrangler pages deploy site` would skip the hashing.
- The copycat check only sees the loaded window (~200 launches, about the last 11h). Older originals aren't known, so the oldest copy inside the window counts as "original". This is documented on /docs; all-time history is planned.
- Data can lag up to ~90s (45s Worker cache + 45s poll).
- If Pons is slow, the Worker stops after a 10s budget and serves a partial feed (fewer pages), which shortens copycat history for that refresh.
- `.html` URLs 308-redirect to clean URLs (`/docs.html` → `/docs`). This is Pages behavior and harmless.
- Both addresses are subdomains of quintelagent.com (same Cloudflare account). The Worker domain is set in `worker/wrangler.toml` (`routes`); if it changes, update `SCANNER_API` in config.js and `connect-src` in `site/_headers`.

## Decisions I made (logged per instructions)
- Brand "Lowfloat Labs", ticker placeholder `$SCAN`, project names `lowfloat-scanner` / `lowfloat-scanner-api`.
- 45s cache + 45s poll; 5 pages (~200 launches) per refresh.
- Score weights: website 20, X 20, tax 15, original 20, activity 25. "Borrowed" websites (t.co, axiom.trade, nvidia.com, etc.) get 5, and X post links get 10, because real launches do this a lot.
- Copycat matching uses the name only, not the symbol (short tickers collide too often).
- No token artwork shown (avoids hotlinking unvetted images).
- Built the shared layout inside `scanner/` because `_shared/` doesn't exist yet. I didn't touch any other folder.
- Pages project created with `wrangler pages project create --force` (wrangler 4.169 otherwise redirects Pages to Workers).
