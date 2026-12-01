// Docs page: fill ticker + optional top-bar links from config.js (external file so CSP can forbid inline scripts).
(function () {
  "use strict";
  var C = window.COIN || {}, L = window.LINKS || {};
  var t = "$" + String(C.ticker || "SCAN").replace(/^\$/, "");
  document.querySelectorAll("[data-ticker]").forEach(function (el) { el.textContent = t; });
  function ok(u) { try { var p = new URL(u); return p.protocol === "https:" ? p.href : null; } catch (e) { return null; } }
  var gh = ok(L.github), x = ok(L.x);
  if (gh) { var g = document.getElementById("link-github"); g.href = gh; g.hidden = false; }
  if (x) { var e = document.getElementById("link-x"); e.href = x; e.hidden = false; }
})();
