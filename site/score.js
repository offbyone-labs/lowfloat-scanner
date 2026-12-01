// Lowfloat Labs — Launch Scanner scoring.
// Pure functions, no DOM. Used by the page (window.Scanner) and by node tests (module.exports).
(function (root) {
  "use strict";

  var WEIGHTS = { website: 20, x: 20, tax: 15, original: 20, activity: 25 };
  var TRADES_CAP = 200; // trades at which the trades half of activity maxes out
  var VOLUME_CAP = 10000; // USD at which the volume half of activity maxes out

  // Domains that are not a project's own site: shorteners, socials, big brands,
  // trading terminals. A launch pointing its "website" here gets partial credit only.
  var BORROWED_SITE_HOSTS = [
    "t.co", "bit.ly", "tinyurl.com", "linktr.ee",
    "x.com", "twitter.com", "t.me", "telegram.me", "discord.gg", "discord.com",
    "youtube.com", "youtu.be", "reddit.com", "tiktok.com", "instagram.com", "facebook.com",
    "github.com", "medium.com", "google.com", "docs.google.com",
    "ponsfamily.com", "axiom.trade", "padre.gg", "trade.padre.gg", "gmgn.ai", "dexscreener.com",
    "nvidia.com", "tesla.com", "apple.com", "openai.com", "cursor.com", "robinhood.com", "x.ai",
  ];

  function hostOf(url) {
    if (typeof url !== "string" || !url) return null;
    try {
      var u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") return null;
      return u.hostname.toLowerCase().replace(/^www\./, "");
    } catch (e) {
      return null;
    }
  }

  function hostMatches(host, list) {
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (host === d || host.slice(-(d.length + 1)) === "." + d) return true;
    }
    return false;
  }

  // Returns { kind: "own" | "borrowed" | "none", host }
  function classifyWebsite(url) {
    var host = hostOf(url);
    if (!host) return { kind: "none", host: null };
    if (hostMatches(host, BORROWED_SITE_HOSTS)) return { kind: "borrowed", host: host };
    return { kind: "own", host: host };
  }

  // Returns { kind: "profile" | "post" | "other" | "none", handle }
  function classifyX(url) {
    var host = hostOf(url);
    if (!host) return { kind: "none", handle: null };
    if (host !== "x.com" && host !== "twitter.com" && host !== "mobile.twitter.com") {
      return { kind: "other", handle: null };
    }
    var parts;
    try {
      parts = new URL(url).pathname.split("/").filter(Boolean);
    } catch (e) {
      return { kind: "none", handle: null };
    }
    if (parts.length === 0) return { kind: "other", handle: null };
    var reserved = ["i", "home", "search", "intent", "share", "hashtag", "explore"];
    if (reserved.indexOf(parts[0].toLowerCase()) !== -1) return { kind: "other", handle: null };
    if (parts.length >= 2 && (parts[1] === "status" || parts[1] === "statuses")) {
      return { kind: "post", handle: parts[0] };
    }
    if (parts.length === 1 && /^[A-Za-z0-9_]{1,15}$/.test(parts[0])) return { kind: "profile", handle: parts[0] };
    return { kind: "other", handle: parts[0] };
  }

  function taxPoints(bps) {
    if (bps === null || bps === undefined || bps === "") return 0; // unknown tax earns nothing
    var b = Number(bps);
    if (!isFinite(b) || b < 0) return 0;
    if (b === 0) return 15;
    if (b <= 200) return 10;
    if (b <= 300) return 5;
    return 0;
  }

  function logShare(v, cap) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.min(1, Math.log10(n + 1) / Math.log10(cap + 1));
  }

  function normalizeName(name) {
    return String(name || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  // Marks copycats: a launch whose normalized name matches an EARLIER launch in the set.
  // Returns Map(address -> { originalAddress, originalCreatedAt, priorCount }).
  function findCopycats(items) {
    var sorted = items
      .filter(function (it) { return it && it.address && normalizeName(it.name); })
      .slice()
      .sort(function (a, b) {
        var d = (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
        return d !== 0 ? d : String(a.address).localeCompare(String(b.address));
      });
    var firstByName = new Map();
    var countByName = new Map();
    var out = new Map();
    sorted.forEach(function (it) {
      var key = normalizeName(it.name);
      var first = firstByName.get(key);
      var prior = countByName.get(key) || 0;
      if (first) {
        out.set(it.address, {
          originalAddress: first.address,
          originalCreatedAt: Number(first.createdAt) || null,
          priorCount: prior,
        });
      } else {
        firstByName.set(key, it);
      }
      countByName.set(key, prior + 1);
    });
    return out;
  }

  function scoreItem(it, copycatInfo) {
    var site = classifyWebsite(it.socials && it.socials.website);
    var x = classifyX(it.socials && it.socials.twitter);
    var parts = {
      website: site.kind === "own" ? WEIGHTS.website : site.kind === "borrowed" ? 5 : 0,
      x: x.kind === "profile" ? WEIGHTS.x : x.kind === "none" ? 0 : 10,
      tax: taxPoints(it.creatorTaxBps),
      original: copycatInfo ? 0 : WEIGHTS.original,
      activity:
        Math.round(
          (logShare(it.tradeCount, TRADES_CAP) * (WEIGHTS.activity / 2) +
            logShare(it.volumeUsd, VOLUME_CAP) * (WEIGHTS.activity / 2)) * 10
        ) / 10,
    };
    var total = Math.round(parts.website + parts.x + parts.tax + parts.original + parts.activity);
    return {
      score: Math.max(0, Math.min(100, total)),
      parts: parts,
      site: site,
      x: x,
      copycat: copycatInfo || null,
    };
  }

  // Scores a whole feed. Returns new objects: { ...item, scan: scoreItem(...) }.
  function scoreFeed(items) {
    var list = Array.isArray(items) ? items : [];
    var copies = findCopycats(list);
    return list.map(function (it) {
      var copy = Object.assign({}, it);
      copy.scan = scoreItem(it, copies.get(it.address) || null);
      return copy;
    });
  }

  function median(nums) {
    var a = nums.filter(function (n) { return isFinite(n); }).slice().sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  var api = {
    WEIGHTS: WEIGHTS,
    TRADES_CAP: TRADES_CAP,
    VOLUME_CAP: VOLUME_CAP,
    BORROWED_SITE_HOSTS: BORROWED_SITE_HOSTS,
    hostOf: hostOf,
    classifyWebsite: classifyWebsite,
    classifyX: classifyX,
    taxPoints: taxPoints,
    normalizeName: normalizeName,
    findCopycats: findCopycats,
    scoreItem: scoreItem,
    scoreFeed: scoreFeed,
    median: median,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Scanner = api;
})(typeof window !== "undefined" ? window : this);
