#!/usr/bin/env bash
# Deploy the coming-soon page to the "nl" production host.
#
#   ./scripts/deploy.sh              # sync, then verify over HTTPS
#   ./scripts/deploy.sh --no-verify  # sync only
#
# Env overrides: HOST (default: nl), DEST (default: /home/navid/projects/faal)
set -euo pipefail

HOST="${HOST:-nl}"
DEST="${DEST:-/home/navid/projects/faal}"
SITE_URL="${SITE_URL:-https://faal.navidam.ir/}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERIFY=1
[[ "${1:-}" == "--no-verify" ]] && VERIFY=0

echo "==> syncing $REPO_ROOT -> $HOST:$DEST"
ssh "$HOST" "mkdir -p '$DEST'"

# Only public files leave this machine. Docs, scripts, nginx config and git
# metadata stay in the repo (the nginx config is installed separately).
rsync -az --delete --delete-excluded --chmod=D755,F644 \
  --exclude='.git/' \
  --exclude='.gitignore' \
  --exclude='.editorconfig' \
  --exclude='*.md' \
  --exclude='docs/' \
  --exclude='scripts/' \
  --exclude='deploy/' \
  --exclude='Makefile' \
  --exclude='*.log' \
  --exclude='.DS_Store' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='data/' \
  "$REPO_ROOT/" "$HOST:$DEST/"

# The nginx worker (www-data) must be able to traverse the home directory path.
ssh "$HOST" "chmod o+x /home/navid 2>/dev/null || true"

echo "==> deployed $(date -u '+%Y-%m-%dT%H:%M:%SZ')"

if [[ "$VERIFY" == "1" ]]; then
  echo "==> verifying $SITE_URL"
  curl -fsS -o /dev/null -w 'status=%{http_code} time=%{time_total}s size=%{size_download}B\n' "$SITE_URL"
  curl -fsS -o /dev/null -w 'robots=%{http_code} ' "$SITE_URL/robots.txt"
  curl -fsS -o /dev/null -w 'sitemap=%{http_code} ' "$SITE_URL/sitemap.xml"
  curl -fsS -o /dev/null -w 'og=%{http_code}\n' "$SITE_URL/assets/img/og.png"
fi
