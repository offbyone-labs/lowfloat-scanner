// Lowfloat Labs — Launch Scanner API proxy.
// Fetches the newest Pons launches (several pages so the copycat check has history),
// trims them to the fields the page needs, and caches the result for CACHE_SECONDS.
// Public, read-only data: CORS is open, only GET/HEAD/OPTIONS are allowed.

const UPSTREAM = "https://ponsfamily.com/api/launches?sort=newest";
const PAGES = 5; // ~40 items per page → ~200 launches
const CACHE_SECONDS = 45;
const UPSTREAM_TIMEOUT_MS = 8000; // per page
const TOTAL_BUDGET_MS = 10000; // whole build; stays under the page's 15s timeout

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...CORS,
      ...extra,
    },
  });
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v, max = 200) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

function httpUrl(v) {
  const s = str(v, 500);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function trim(item) {
  const socials = item && typeof item.socials === "object" && item.socials ? item.socials : {};
  const address = typeof item.address === "string" && /^0x[0-9a-fA-F]{40}$/.test(item.address) ? item.address.toLowerCase() : null;
  return {
    address,
    name: str(item.name, 80) || "",
    symbol: str(item.symbol, 24) || "",
    createdAt: num(item.createdAt),
    lastTradeAt: num(item.lastTradeAt),
    stage: str(item.stage, 24),
    progress: num(item.progress),
    volumeUsd: num(item.volumeUsd),
    marketCapUsd: num(item.marketCapUsd),
    tradeCount: num(item.tradeCount),
    creatorTaxBps: num(item.creatorTaxBps),
    socials: {
      twitter: httpUrl(socials.twitter),
      website: httpUrl(socials.website),
      telegram: httpUrl(socials.telegram),
    },
  };
}

async function fetchPage(cursor, timeoutMs) {
  const url = cursor ? `${UPSTREAM}&cursor=${encodeURIComponent(cursor)}` : UPSTREAM;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "lowfloat-scanner/1.0" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.items)) throw new Error("upstream returned no items");
    return data;
  } finally {
    clearTimeout(t);
  }
}

async function buildFeed() {
  const items = [];
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  let partial = false;
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  for (let i = 0; i < PAGES; i++) {
    let timeout = UPSTREAM_TIMEOUT_MS;
    if (i > 0) {
      const left = deadline - Date.now();
      if (left < 1000) { partial = true; break; } // slow upstream: ship what we have
      timeout = Math.min(UPSTREAM_TIMEOUT_MS, left);
    }
    let data;
    try {
      data = await fetchPage(cursor, timeout);
    } catch (err) {
      if (i === 0) throw err; // nothing usable at all
      partial = true; // keep what we have; copycat history is just shorter
      break;
    }
    pages++;
    for (const raw of data.items) {
      const it = trim(raw);
      if (!it.address || seen.has(it.address)) continue;
      seen.add(it.address);
      items.push(it);
    }
    cursor = typeof data.nextCursor === "string" && data.nextCursor ? data.nextCursor : null;
    if (!cursor) break;
  }
  return {
    source: "https://ponsfamily.com/api/launches?sort=newest",
    fetchedAt: Math.floor(Date.now() / 1000),
    pages,
    partial,
    count: items.length,
    items,
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "method not allowed" }, 405, { Allow: "GET, HEAD, OPTIONS" });
    }

    if (url.pathname === "/" || url.pathname === "/health") {
      return json({ ok: true, service: "lowfloat-scanner-api", endpoints: ["/launches"] });
    }
    if (url.pathname !== "/launches") return json({ error: "not found" }, 404);

    // Cache key ignores query strings so callers can't bust the cache.
    const cacheKey = new Request(`${url.origin}/launches`, { method: "GET" });
    const cache = caches.default;
    const hit = await cache.match(cacheKey);
    if (hit) {
      const r = new Response(hit.body, hit);
      r.headers.set("X-Cache", "HIT");
      // On a zone (custom domain) the Cache API rewrites max-age to the zone's
      // Browser Cache TTL (hours). Reset it so browsers never hold a stale feed.
      r.headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`);
      return r;
    }

    let feed;
    try {
      feed = await buildFeed();
    } catch (err) {
      return json(
        { error: "Pons feed unavailable", detail: String(err && err.message ? err.message : err) },
        502,
        { "Cache-Control": "no-store" }
      );
    }

    const res = json(feed, 200, {
      "Cache-Control": `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
      "X-Cache": "MISS",
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  },
};
