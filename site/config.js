// The ONE place to change launch-day values. Redeploy after editing.
// Launch morning: set ca to the contract address and ponsUrl to the coin's Pons page
// (https://ponsfamily.com/launchpad/<ca>), then redeploy with ./deploy.sh (not plain wrangler).
window.COIN = {
  ticker: "SCAN",
  ca: "0xbf9230ec1ce1ea08d10b28995fabde8f77ee976e",
  ponsUrl: "https://ponsfamily.com/launchpad/0xbf9230ec1ce1ea08d10b28995fabde8f77ee976e",
};

// Top-bar links. Leave null to hide a link (no dead links on the page).
window.LINKS = {
  github: null, // e.g. "https://github.com/lowfloatlabs/launch-scanner"
  x: "https://x.com/LowFloatLabs",
};

// Feed proxy (Cloudflare Worker in ../worker). Pons' API has no CORS headers.
window.SCANNER_API = "https://scanner-api.quintelagent.com/launches";

// Public chain links.
window.CHAIN = {
  ponsTokenBase: "https://ponsfamily.com/launchpad/",
  explorerAddressBase: "https://robin.etherscan.io/address/",
};
