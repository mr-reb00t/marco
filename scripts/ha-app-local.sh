#!/usr/bin/env bash
# Makes a folder that Home Assistant installs as a local app, with Marco as it is in this checkout (to try a change
# before a release). Copy the folder to /addons on Home Assistant (the Samba or SSH app shows it), then
# Settings > Apps > Install app > menu > Check for updates: it is under "Local apps".
#   npm ci && npm run build && scripts/ha-app-local.sh /tmp/marco
# The published app (homeassistant/app/marco) starts from the released image instead.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:?usage: scripts/ha-app-local.sh <folder to create>}"

[ -f "$ROOT/dist/admin/index.html" ] || { echo "dist/ is missing: run npm run build first" >&2; exit 1; }
[ ! -e "$OUT" ] || { echo "$OUT already exists" >&2; exit 1; }

cp -R "$ROOT/homeassistant/app/marco" "$OUT"
cp -R "$ROOT/server" "$ROOT/dist" "$ROOT/package.json" "$ROOT/package-lock.json" "$OUT/"
rm -rf "$OUT/server/test"
sed -i.bak 's/^name: .*/name: "Marco (local)"/' "$OUT/config.yaml" && rm "$OUT/config.yaml.bak"
# the runtime of the repository's Dockerfile, with the web interface already built
cat > "$OUT/Dockerfile" <<'DOCKERFILE'
FROM node:22-alpine
ENV NODE_ENV=production MARCO_INSTALL=docker PORT=3000 DATA_DIR=/data SETUP_REQUIRE_TOKEN=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server ./server
COPY dist ./dist
CMD ["node", "server/haStart.js"]
DOCKERFILE
echo "$OUT is ready: copy it to /addons on Home Assistant"
