// The ONE place to change launch-day values. Redeploy after editing.
// Launch morning: set ca to the contract address and ponsUrl to the coin's Pons page
// (https://ponsfamily.com/launchpad/<ca>), then redeploy with ./deploy.sh (not plain wrangler).
window.COIN = {
  ticker: "SCAN",
  ca: null,
  ponsUrl: null,
};

// Top-bar links. Leave null to hide a link (no dead links on the page).
window.LINKS = {
  github: null, // e.g. "https://github.com/lowfloatlabs/launch-scanner"
  x: null, // e.g. "https://x.com/lowfloatlabs"
};

// Feed proxy (Cloudflare Worker in ../worker). Pons' API has no CORS headers.
window.SCANNER_API = "https://scanner-api.quintelagent.com/launches";

// Public chain links.
window.CHAIN = {
  ponsTokenBase: "https://ponsfamily.com/launchpad/",
  explorerAddressBase: "https://robin.etherscan.io/address/",
};
