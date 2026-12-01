#!/usr/bin/env bash
# Deploy the scanner site to Cloudflare Pages.
#
# Why this script: the site is served on scanner.quintelagent.com, and that
# zone tells browsers to keep .js/.css files for 4 hours. To make sure a new
# config.js (e.g. the launch-day contract address) reaches every visitor right
# away, each deploy copies site/ to a temp folder and adds a content hash to
# every local script/style URL (config.js -> config.js?v=1a2b3c4d). The HTML
# itself is never cached, so visitors always load the newest files.
#
# Usage:  ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
cp -R site/. "$BUILD/"

python3 - "$BUILD" <<'PY'
import hashlib, pathlib, re, sys
root = pathlib.Path(sys.argv[1])
def stamp(name):
    f = root / name
    return hashlib.sha256(f.read_bytes()).hexdigest()[:10] if f.is_file() else None
pat = re.compile(r'((?:src|href)=")([A-Za-z0-9_-]+\.(?:js|css|svg))(")')
for page in root.glob("*.html"):
    html = page.read_text()
    def repl(m):
        h = stamp(m.group(2))
        return f'{m.group(1)}{m.group(2)}?v={h}{m.group(3)}' if h else m.group(0)
    page.write_text(pat.sub(repl, html))
    print(f"stamped {page.name}")
PY

npx wrangler pages deploy "$BUILD" --project-name lowfloat-scanner --branch main --commit-dirty=true
