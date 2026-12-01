// Lowfloat Labs — Launch Scanner front end. Plain JS, no framework.
(function () {
  "use strict";

  var COIN = window.COIN || { ticker: "SCAN", ca: null, ponsUrl: null };
  var LINKS = window.LINKS || {};
  var CHAIN = window.CHAIN || {
    ponsTokenBase: "https://ponsfamily.com/launchpad/",
    explorerAddressBase: "https://robin.etherscan.io/address/",
  };
  var API = window.SCANNER_API;
  var S = window.Scanner;

  var REFRESH_MS = 45000;
  var FETCH_TIMEOUT_MS = 15000;
  var LIVE_WINDOW_S = 300; // LIVE = a trade in the last 5 minutes
  var PAGE_SIZE = 50;
  var STORE_KEY = "lowfloat-scanner-filters-v1";

  var state = {
    items: [], // scored items
    fetchedAt: null, // unix seconds (Worker build time)
    receivedAt: null, // ms, local time the response arrived
    pages: 0,
    partial: false,
    error: null,
    loading: false,
    firstLoadDone: false,
    known: new Set(), // addresses seen in earlier refreshes
    maxSeenCreatedAt: 0, // newest createdAt seen so far
    fresh: new Set(), // addresses that appeared after the first load (NEW)
    expanded: new Set(),
    limit: PAGE_SIZE,
    nextRefreshAt: null,
    filters: { q: "", min: 0, hideCopy: false, liveOnly: false, sort: "createdAt", dir: "desc" },
  };

  var $ = function (id) { return document.getElementById(id); };

  // ---------- helpers ----------
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) {
    if (typeof u !== "string") return null;
    try {
      var p = new URL(u);
      return p.protocol === "https:" || p.protocol === "http:" ? p.href : null;
    } catch (e) { return null; }
  }
  function isAddr(a) { return typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a); }
  function shortAddr(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
  function nowS() { return Date.now() / 1000; }
  function ago(sec) {
    if (!isFinite(sec)) return "—";
    sec = Math.max(0, Math.floor(sec));
    if (sec < 60) return sec + "s";
    if (sec < 3600) return Math.floor(sec / 60) + "m";
    if (sec < 86400) return Math.floor(sec / 3600) + "h";
    return Math.floor(sec / 86400) + "d";
  }
  function usd(n) {
    n = Number(n);
    if (!isFinite(n)) return "—";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + Math.round(n);
  }
  function int(n) {
    n = Number(n);
    return isFinite(n) ? Math.round(n).toLocaleString("en-US") : "—";
  }
  function pct(bps) {
    var b = Number(bps);
    if (bps == null || !isFinite(b)) return "—";
    var p = b / 100;
    return (p % 1 === 0 ? p.toFixed(0) : p.toFixed(2).replace(/0$/, "")) + "%";
  }
  function ponsUrl(addr) { return isAddr(addr) ? CHAIN.ponsTokenBase + addr : null; }
  function isLive(it) { return Number(it.lastTradeAt) > 0 && nowS() - Number(it.lastTradeAt) <= LIVE_WINDOW_S; }

  var ICON = {
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h3.2l3 4.1L11.9 2H14l-4.8 5.4L14.3 14h-3.2L7.9 9.6 4 14H1.9l5.1-5.8z" fill="currentColor"/></svg>',
    web: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.8 8h12.4M8 1.8c1.8 1.9 2.6 3.9 2.6 6.2S9.8 12.3 8 14.2M8 1.8C6.2 3.7 5.4 5.7 5.4 8s.8 4.3 2.6 6.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    chev: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  };

  // ---------- persistence (per-viewer convenience only) ----------
  function loadFilters() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var f = JSON.parse(raw);
      var sorts = ["createdAt", "score", "volumeUsd", "tradeCount", "marketCapUsd", "creatorTaxBps"];
      if (typeof f.min === "number" && f.min >= 0 && f.min <= 100) state.filters.min = f.min;
      if (typeof f.hideCopy === "boolean") state.filters.hideCopy = f.hideCopy;
      if (typeof f.liveOnly === "boolean") state.filters.liveOnly = f.liveOnly;
      if (sorts.indexOf(f.sort) !== -1) state.filters.sort = f.sort;
      if (f.dir === "asc" || f.dir === "desc") state.filters.dir = f.dir;
    } catch (e) { /* storage unavailable: defaults are fine */ }
  }
  function saveFilters() {
    try {
      var f = state.filters;
      localStorage.setItem(STORE_KEY, JSON.stringify({ min: f.min, hideCopy: f.hideCopy, liveOnly: f.liveOnly, sort: f.sort, dir: f.dir }));
    } catch (e) { /* ignore */ }
  }

  // ---------- CA strip + top links ----------
  function setupChrome() {
    var ticker = "$" + String(COIN.ticker || "SCAN").replace(/^\$/, "");
    document.querySelectorAll("[data-ticker]").forEach(function (el) { el.textContent = ticker; });

    var gh = safeUrl(LINKS.github), x = safeUrl(LINKS.x);
    if (gh) { $("link-github").href = gh; $("link-github").hidden = false; }
    if (x) { $("link-x").href = x; $("link-x").hidden = false; }

    var ca = typeof COIN.ca === "string" ? COIN.ca.trim() : "";
    var val = $("ca-value");
    if (!isAddr(ca)) {
      val.textContent = "launching today on Pons";
      val.classList.add("placeholder");
      $("ca-copy").hidden = true;
      $("ca-buy").hidden = true;
      $("ca-explorer").hidden = true;
      return;
    }
    val.textContent = ca;
    val.classList.remove("placeholder");
    val.title = ca;
    var copyBtn = $("ca-copy");
    copyBtn.hidden = false;
    copyBtn.addEventListener("click", function () { copyText(ca, $("ca-copy-label")); });
    var buy = safeUrl(COIN.ponsUrl) || CHAIN.ponsTokenBase + ca;
    $("ca-buy").href = buy;
    $("ca-buy").hidden = false;
    $("ca-explorer").href = CHAIN.explorerAddressBase + ca;
    $("ca-explorer").hidden = false;
  }

  function copyText(text, labelEl) {
    var done = function (ok) {
      var prev = "Copy CA";
      labelEl.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(function () { labelEl.textContent = prev; }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  // ---------- data ----------
  function fetchFeed() {
    if (state.loading) return;
    if (!API) { state.error = "No feed URL configured"; renderAll(); return; }
    state.loading = true;
    setFeedState();
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, FETCH_TIMEOUT_MS);
    fetch(API, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined, headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (body) {
          if (!r.ok) throw new Error((body && body.error) || "HTTP " + r.status);
          if (!body || !Array.isArray(body.items)) throw new Error("Unexpected response");
          return body;
        });
      })
      .then(function (body) {
        var scored = S.scoreFeed(body.items.filter(function (it) { return it && isAddr(it.address); }));
        // NEW = not seen before AND newer than anything we'd already seen
        // (so a partial first load doesn't mark hours-old launches as NEW later).
        var prevMax = state.maxSeenCreatedAt;
        if (state.firstLoadDone) {
          scored.forEach(function (it) {
            if (!state.known.has(it.address) && Number(it.createdAt) > prevMax) state.fresh.add(it.address);
          });
        }
        scored.forEach(function (it) {
          state.known.add(it.address);
          var c = Number(it.createdAt);
          if (isFinite(c) && c > state.maxSeenCreatedAt) state.maxSeenCreatedAt = c;
        });
        state.items = scored;
        state.fetchedAt = Number(body.fetchedAt) || Math.floor(nowS());
        state.receivedAt = Date.now();
        state.pages = Number(body.pages) || 0;
        state.partial = !!body.partial;
        state.error = null;
        state.firstLoadDone = true;
      })
      .catch(function (err) {
        state.error = err && err.name === "AbortError" ? "Request timed out" : (err && err.message) || "Network error";
      })
      .then(function () {
        clearTimeout(timer);
        state.loading = false;
        state.nextRefreshAt = Date.now() + (state.error && !state.items.length ? 15000 : REFRESH_MS);
        renderAll();
      });
  }

  // ---------- filtering / sorting ----------
  function visibleItems() {
    var f = state.filters;
    var q = f.q.trim().toLowerCase().replace(/^\$/, "");
    var list = state.items.filter(function (it) {
      if (f.hideCopy && it.scan.copycat) return false;
      if (it.scan.score < f.min) return false;
      if (f.liveOnly && !isLive(it)) return false;
      if (q) {
        var hay = (it.name + " " + it.symbol + " " + it.address).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = f.sort, dir = f.dir === "asc" ? 1 : -1;
    list.sort(function (a, b) {
      var va = key === "score" ? a.scan.score : Number(a[key]);
      var vb = key === "score" ? b.scan.score : Number(b[key]);
      if (!isFinite(va)) va = -Infinity;
      if (!isFinite(vb)) vb = -Infinity;
      if (va !== vb) return (va - vb) * dir;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return list;
  }

  // ---------- rendering ----------
  function socialsCell(it) {
    var sc = it.scan, out = "";
    var tw = safeUrl(it.socials && it.socials.twitter);
    if (tw) {
      var xWeak = sc.x.kind !== "profile";
      var xTitle = sc.x.kind === "profile" ? "X profile @" + sc.x.handle : sc.x.kind === "post" ? "X link is a post by @" + sc.x.handle + ", not a profile" : "X link is not an X profile";
      out += '<a class="soc' + (xWeak ? " weak" : "") + '" href="' + esc(tw) + '" target="_blank" rel="noopener noreferrer nofollow" title="' + esc(xTitle) + '" aria-label="' + esc(xTitle) + '">' + ICON.x + "</a>";
    } else {
      out += '<span class="soc none" title="No X link" aria-label="No X link">' + ICON.x + "</span>";
    }
    var web = safeUrl(it.socials && it.socials.website);
    if (web) {
      var wWeak = sc.site.kind !== "own";
      var wTitle = wWeak ? "Website points to " + sc.site.host + " (not its own site)" : "Website " + sc.site.host;
      out += '<a class="soc' + (wWeak ? " weak" : "") + '" href="' + esc(web) + '" target="_blank" rel="noopener noreferrer nofollow" title="' + esc(wTitle) + '" aria-label="' + esc(wTitle) + '">' + ICON.web + "</a>";
    } else {
      out += '<span class="soc none" title="No website" aria-label="No website">' + ICON.web + "</span>";
    }
    return out;
  }

  function flagsCell(it) {
    var f = "";
    if (it.scan.copycat) f += '<span class="copy-chip" title="Same name as an earlier launch">COPYCAT</span>';
    if (isLive(it)) f += '<span class="live-chip" title="Traded in the last 5 minutes">LIVE</span>';
    if (state.fresh.has(it.address)) f += '<span class="new-chip" title="Appeared since you opened this page">NEW</span>';
    if (it.stage === "graduated") f += '<span class="grad-chip" title="Graduated from the bonding curve">GRAD</span>';
    return f || '<span class="muted mono">—</span>';
  }

  function breakdown(it) {
    var sc = it.scan, p = sc.parts, W = S.WEIGHTS;
    function item(label, pts, max, why) {
      return '<div class="bd-item' + (pts === 0 ? " bd-zero" : "") + '"><span class="micro mono">' + label + '</span><span class="bd-pts">' + pts + "<small> / " + max + '</small></span><span class="bd-why">' + why + "</span></div>";
    }
    var siteWhy = sc.site.kind === "own" ? "Own domain: " + esc(sc.site.host)
      : sc.site.kind === "borrowed" ? "Points to " + esc(sc.site.host) + ", not its own site"
      : "No website";
    var xWhy = sc.x.kind === "profile" ? "Profile @" + esc(sc.x.handle)
      : sc.x.kind === "post" ? "Links a post by @" + esc(sc.x.handle) + ", not a profile"
      : sc.x.kind === "other" ? "Link isn't an X profile"
      : "No X link";
    var taxWhy = it.creatorTaxBps == null ? "Tax unknown" : pct(it.creatorTaxBps) + " creator tax on trades";
    var origWhy;
    if (sc.copycat) {
      var o = sc.copycat;
      var gap = isFinite(o.originalCreatedAt) && isFinite(Number(it.createdAt)) ? ago(Number(it.createdAt) - o.originalCreatedAt) + " after " : "after ";
      var ou = ponsUrl(o.originalAddress);
      origWhy = "Same name, launched " + gap + (ou ? '<a href="' + esc(ou) + '" target="_blank" rel="noopener noreferrer">the first one (' + esc(shortAddr(o.originalAddress)) + ")</a>" : "an earlier launch") +
        (o.priorCount > 1 ? ". " + o.priorCount + " earlier launches use this name" : "");
    } else {
      origWhy = "No earlier launch with this name in the feed";
    }
    var actWhy = int(it.tradeCount) + " trades · " + usd(it.volumeUsd) + " volume";
    return '<div class="bd">' +
      item("Website", p.website, W.website, siteWhy) +
      item("X", p.x, W.x, xWhy) +
      item("Tax", p.tax, W.tax, taxWhy) +
      item("Original", p.original, W.original, origWhy) +
      item("Activity", p.activity, W.activity, actWhy) +
      '</div><p class="bd-foot muted mono">Total ' + sc.score + ' / 100 · <a href="docs.html#score">How the score works</a> · <a href="' + esc(ponsUrl(it.address)) + '" target="_blank" rel="noopener noreferrer">Open on Pons</a></p>';
  }

  function rowHtml(it) {
    var sc = it.scan;
    var open = state.expanded.has(it.address);
    var nameTitle = esc(it.name) + " ($" + esc(it.symbol) + ")";
    var cls = "row" + (sc.copycat ? " is-copy" : "") + (state.fresh.has(it.address) && !state.renderedFresh.has(it.address) ? " is-new" : "");
    var copyLine = sc.copycat ? '<span class="copy-of">copy of ' + esc(shortAddr(sc.copycat.originalAddress)) + "</span>" : "";
    var html =
      '<tr class="' + cls + '" data-addr="' + esc(it.address) + '">' +
      '<td class="c-age" title="' + esc(new Date(Number(it.createdAt) * 1000).toUTCString()) + '">' + ago(nowS() - Number(it.createdAt)) + "</td>" +
      '<td class="c-name"><a class="nm" href="' + esc(ponsUrl(it.address)) + '" target="_blank" rel="noopener noreferrer" data-focus="n-' + esc(it.address) + '" aria-label="' + nameTitle + ', score ' + sc.score + (sc.copycat ? ", copycat" : "") + ', open on Pons">' + esc(it.name || "(no name)") + '</a><span class="sym">$' + esc(it.symbol) + "</span>" +
        '<span class="addr">' + esc(shortAddr(it.address)) + "</span>" + copyLine + "</td>" +
      '<td class="c-score"><div class="score" title="Score ' + sc.score + ' / 100"><span class="score-n">' + sc.score + '</span><span class="score-bar"><i data-w="' + sc.score + '"></i></span></div></td>' +
      '<td class="c-flags">' + flagsCell(it) + "</td>" +
      '<td class="c-soc">' + socialsCell(it) + "</td>" +
      '<td class="c-num" data-label="Tax">' + pct(it.creatorTaxBps) + "</td>" +
      '<td class="c-num" data-label="Trades">' + int(it.tradeCount) + "</td>" +
      '<td class="c-num" data-label="Vol">' + usd(it.volumeUsd) + "</td>" +
      '<td class="c-num" data-label="MCap">' + usd(it.marketCapUsd) + "</td>" +
      '<td class="c-more"><button class="more-btn" type="button" data-more="' + esc(it.address) + '" data-focus="m-' + esc(it.address) + '" aria-expanded="' + open + '" aria-label="Score breakdown for ' + nameTitle + '"><span class="lbl">Why ' + sc.score + "</span>" + ICON.chev + "</button></td>" +
      "</tr>";
    if (open) html += '<tr class="detail"><td colspan="10">' + breakdown(it) + "</td></tr>";
    return html;
  }

  function renderTable() {
    var body = $("feed-body");
    // Remember keyboard focus so the 45s refresh doesn't throw it away.
    var ae = document.activeElement;
    var focusKey = ae && body.contains(ae) && ae.getAttribute ? ae.getAttribute("data-focus") : null;
    if (!state.items.length) {
      if (state.error) {
        body.innerHTML = '<tr class="state-row"><td colspan="10"><span class="mono red-text">Feed unavailable: ' + esc(state.error) + '</span><br /><button class="btn btn-ghost" type="button" id="retry">Retry now</button></td></tr>';
        var r = $("retry");
        if (r) r.addEventListener("click", fetchFeed);
        $("feed-count").textContent = "Feed unavailable";
      } else {
        body.innerHTML = '<tr class="state-row"><td colspan="10"><span class="mono muted">Loading the newest launches…</span></td></tr>';
        $("feed-count").textContent = "Loading";
      }
      $("show-more").hidden = true;
      return;
    }
    var list = visibleItems();
    if (!list.length) {
      body.innerHTML = '<tr class="state-row"><td colspan="10"><span class="mono muted">No launches match these filters.</span></td></tr>';
    } else {
      body.innerHTML = list.slice(0, state.limit).map(rowHtml).join("");
      // Set bar widths via CSSOM (CSP forbids inline style attributes).
      body.querySelectorAll(".score-bar i[data-w]").forEach(function (el) {
        el.style.width = Math.max(0, Math.min(100, Number(el.getAttribute("data-w")) || 0)) + "%";
      });
    }
    list.slice(0, state.limit).forEach(function (it) { if (state.fresh.has(it.address)) state.renderedFresh.add(it.address); });
    var shown = Math.min(list.length, state.limit);
    $("feed-count").textContent = list.length
      ? "Showing " + shown + " of " + list.length + " matching · " + state.items.length + " in feed"
      : "No launches match these filters · " + state.items.length + " in feed";
    if (focusKey) {
      var target = body.querySelector('[data-focus="' + focusKey.replace(/[^a-z0-9-]/gi, "") + '"]');
      if (target) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
    }
    $("show-more").hidden = list.length <= state.limit;

    document.querySelectorAll(".feed th button[data-sort]").forEach(function (b) {
      var on = b.getAttribute("data-sort") === state.filters.sort;
      b.classList.toggle("active", on);
      b.classList.toggle("asc", on && state.filters.dir === "asc");
      b.closest("th").setAttribute("aria-sort", on ? (state.filters.dir === "asc" ? "ascending" : "descending") : "none");
    });
  }

  function renderStats() {
    var items = state.items;
    if (!items.length) { $("stats").hidden = true; return; }
    var copies = items.filter(function (i) { return i.scan.copycat; }).length;
    var both = items.filter(function (i) { return i.scan.site.kind === "own" && i.scan.x.kind === "profile"; }).length;
    var med = S.median(items.map(function (i) { return i.scan.score; }));
    $("s-count").textContent = items.length;
    $("s-copy").textContent = copies + " (" + Math.round((copies / items.length) * 100) + "%)";
    $("s-both").textContent = Math.round((both / items.length) * 100) + "%";
    $("s-median").textContent = med == null ? "—" : String(Math.round(med));
    var oldest = Math.min.apply(null, items.map(function (i) { return Number(i.createdAt) || Infinity; }));
    $("s-window").textContent = "Window: launches from the last " + ago(nowS() - oldest) + " (" + state.pages + " API page" + (state.pages === 1 ? "" : "s") + (state.partial ? ", partial" : "") + "). Recomputed on every refresh.";
    $("stats").hidden = false;
  }

  function setFeedState() {
    var dot = $("feed-dot"), st = $("feed-state");
    dot.classList.remove("ok", "err");
    if (state.error && !state.items.length) { dot.classList.add("err"); st.textContent = "Feed offline"; }
    else if (state.error) { dot.classList.add("err"); st.textContent = "Refresh failed, showing last data"; }
    else if (state.items.length) { dot.classList.add("ok"); st.textContent = "Live · " + state.items.length + " launches"; }
    else st.textContent = "Connecting to feed";
    if (state.loading && state.items.length) st.textContent = "Refreshing…";
  }

  function renderAll() {
    setFeedState();
    renderTable();
    renderStats();
    $("feed-meta").textContent = state.items.length ? "Newest launches from ponsfamily.com · scored in your browser" : "Newest launches from ponsfamily.com";
    tick();
  }

  // ---------- clocks (1s) ----------
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function tick() {
    var d = new Date();
    $("utc-clock").textContent = pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds());
    $("utc-clock").setAttribute("datetime", d.toISOString());
    if (state.fetchedAt) {
      // fetchedAt is when the Worker pulled from Pons (it may be cached up to 45s).
      var age = Math.max(0, (state.receivedAt - state.fetchedAt * 1000) / 1000 + (Date.now() - state.receivedAt) / 1000);
      $("updated-ago").textContent = ago(age) + " ago";
    }
    if (state.nextRefreshAt) {
      var left = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
      $("next-refresh").textContent = state.loading ? "now" : left + "s";
      if (left === 0 && !state.loading && !document.hidden) fetchFeed();
    }
  }

  // ---------- events ----------
  function bind() {
    var f = state.filters;
    $("f-search").addEventListener("input", function (e) { f.q = e.target.value; state.limit = PAGE_SIZE; renderTable(); });
    $("f-min").addEventListener("input", function (e) {
      f.min = Number(e.target.value) || 0;
      $("f-min-out").textContent = f.min;
      state.limit = PAGE_SIZE; saveFilters(); renderTable();
    });
    $("f-hide-copy").addEventListener("change", function (e) { f.hideCopy = e.target.checked; state.limit = PAGE_SIZE; saveFilters(); renderTable(); });
    $("f-live-only").addEventListener("change", function (e) { f.liveOnly = e.target.checked; state.limit = PAGE_SIZE; saveFilters(); renderTable(); });
    $("f-sort").addEventListener("change", function (e) { f.sort = e.target.value; f.dir = "desc"; saveFilters(); renderTable(); });
    document.querySelectorAll(".feed th button[data-sort]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-sort");
        if (f.sort === k) f.dir = f.dir === "desc" ? "asc" : "desc";
        else { f.sort = k; f.dir = "desc"; }
        syncSortSelect();
        saveFilters(); renderTable();
      });
    });
    $("show-more").addEventListener("click", function () { state.limit += PAGE_SIZE; renderTable(); });

    var body = $("feed-body");
    body.addEventListener("click", function (e) {
      var more = e.target.closest("[data-more]");
      if (more) {
        var a = more.getAttribute("data-more");
        if (state.expanded.has(a)) state.expanded.delete(a); else state.expanded.add(a);
        more.focus();
        renderTable();
        return;
      }
      if (e.target.closest("a, button")) return; // links/buttons inside rows do their own thing
      var row = e.target.closest("tr.row");
      if (row) openRow(row);
    });

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.nextRefreshAt && Date.now() >= state.nextRefreshAt) fetchFeed();
    });
  }

  function syncSortSelect() {
    var sel = $("f-sort");
    var has = Array.prototype.some.call(sel.options, function (o) { return o.value === state.filters.sort; });
    sel.value = has ? state.filters.sort : "";
  }

  function openRow(row) {
    var url = ponsUrl(row.getAttribute("data-addr"));
    if (!url) return;
    var w = window.open(url, "_blank", "noopener,noreferrer");
    if (w) w.opener = null;
  }

  function applyFiltersToControls() {
    var f = state.filters;
    $("f-min").value = f.min;
    $("f-min-out").textContent = f.min;
    $("f-hide-copy").checked = f.hideCopy;
    $("f-live-only").checked = f.liveOnly;
    syncSortSelect();
  }

  // ---------- boot ----------
  function boot() {
    state.renderedFresh = new Set();
    setupChrome();
    if (!S) { state.error = "Scoring module failed to load"; renderAll(); return; }
    loadFilters();
    applyFiltersToControls();
    bind();
    tick();
    setInterval(tick, 1000);
    fetchFeed();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
