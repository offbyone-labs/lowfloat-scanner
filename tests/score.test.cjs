// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../site/score.js");

const base = (o = {}) => ({
  address: "0x" + "a".repeat(40),
  name: "Alpha",
  symbol: "ALP",
  createdAt: 1000,
  tradeCount: 0,
  volumeUsd: 0,
  creatorTaxBps: 0,
  socials: { twitter: null, website: null },
  ...o,
});

test("perfect launch scores 100", () => {
  const r = S.scoreItem(
    base({
      tradeCount: 200,
      volumeUsd: 10000,
      socials: { twitter: "https://x.com/alpha", website: "https://alpha.xyz" },
    }),
    null
  );
  assert.equal(r.score, 100);
});

test("bare launch scores tax + original only", () => {
  const r = S.scoreItem(base(), null);
  assert.equal(r.score, 35);
  assert.deepEqual(r.parts, { website: 0, x: 0, tax: 15, original: 20, activity: 0 });
});

test("score stays within 0..100 with absurd inputs", () => {
  const r = S.scoreItem(base({ tradeCount: 1e12, volumeUsd: 1e15, creatorTaxBps: -5 }), null);
  assert.ok(r.score >= 0 && r.score <= 100);
  const r2 = S.scoreItem(base({ tradeCount: NaN, volumeUsd: "x", creatorTaxBps: null, socials: null }), { originalAddress: "0x1" });
  assert.ok(r2.score >= 0 && r2.score <= 100);
});

test("tax tiers", () => {
  assert.equal(S.taxPoints(0), 15);
  assert.equal(S.taxPoints(1), 10);
  assert.equal(S.taxPoints(200), 10);
  assert.equal(S.taxPoints(201), 5);
  assert.equal(S.taxPoints(300), 5);
  assert.equal(S.taxPoints(301), 0);
  assert.equal(S.taxPoints(1000), 0);
  assert.equal(S.taxPoints(null), 0);
  assert.equal(S.taxPoints(undefined), 0);
});

test("X link classification", () => {
  assert.equal(S.classifyX("https://x.com/UseHatchr").kind, "profile");
  assert.equal(S.classifyX("https://twitter.com/foo_bar").kind, "profile");
  assert.equal(S.classifyX("https://x.com/Reddit/status/2127493132992340054").kind, "post");
  assert.equal(S.classifyX("https://x.com/i/communities/123").kind, "other");
  assert.equal(S.classifyX("https://www.nvidia.com/x").kind, "other");
  assert.equal(S.classifyX("javascript:alert(1)").kind, "none");
  assert.equal(S.classifyX(null).kind, "none");
});

test("website classification", () => {
  assert.equal(S.classifyWebsite("https://trenchy.tools").kind, "own");
  assert.equal(S.classifyWebsite("https://www.nvidia.com/en-us/").kind, "borrowed");
  assert.equal(S.classifyWebsite("https://t.co/abc").kind, "borrowed");
  assert.equal(S.classifyWebsite("https://axiom.trade/meme/0x1").kind, "borrowed");
  assert.equal(S.classifyWebsite("https://trade.padre.gg/x").kind, "borrowed");
  assert.equal(S.classifyWebsite("https://notnvidia.com").kind, "own");
  assert.equal(S.classifyWebsite("ftp://foo.com").kind, "none");
  assert.equal(S.classifyWebsite("").kind, "none");
});

test("copycat: earliest same-name launch is the original, later ones flagged", () => {
  const items = [
    base({ address: "0x3", name: "Isaac Gr00t", createdAt: 300 }),
    base({ address: "0x1", name: "Isaac Gr00t", createdAt: 100 }),
    base({ address: "0x2", name: "isaac  gr00t!", createdAt: 200 }),
    base({ address: "0x4", name: "Other", createdAt: 150 }),
  ];
  const c = S.findCopycats(items);
  assert.equal(c.has("0x1"), false);
  assert.equal(c.has("0x4"), false);
  assert.equal(c.get("0x2").originalAddress, "0x1");
  assert.equal(c.get("0x3").originalAddress, "0x1");
  assert.equal(c.get("0x3").priorCount, 2);
});

test("copycat: empty / symbol-only names are never matched", () => {
  const c = S.findCopycats([base({ address: "0x1", name: "$$$" }), base({ address: "0x2", name: "$$$", createdAt: 2000 })]);
  assert.equal(c.size, 0);
});

test("scoreFeed zeroes the original points for copycats only", () => {
  const out = S.scoreFeed([
    base({ address: "0x1", name: "Dup", createdAt: 1 }),
    base({ address: "0x2", name: "Dup", createdAt: 2 }),
  ]);
  const byAddr = Object.fromEntries(out.map((o) => [o.address, o]));
  assert.equal(byAddr["0x1"].scan.parts.original, 20);
  assert.equal(byAddr["0x2"].scan.parts.original, 0);
  assert.ok(byAddr["0x2"].scan.copycat);
});

test("median", () => {
  assert.equal(S.median([3, 1, 2]), 2);
  assert.equal(S.median([1, 2, 3, 4]), 2.5);
  assert.equal(S.median([]), null);
});
