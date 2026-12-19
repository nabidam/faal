#!/usr/bin/env bash
# Deploy the site to the "nl" production host: the built app at /app/ first,
# then the coming-soon page at the site root.
#
#   ./scripts/deploy.sh              # sync, then verify over HTTPS
#   ./scripts/deploy.sh --no-verify  # sync only
#   ./scripts/deploy.sh --dry-run    # print what both syncs would change; write nothing
#
# Env overrides: HOST (default: nl), DEST (default: /home/navid/projects/faal)
set -euo pipefail

HOST="${HOST:-nl}"
DEST="${DEST:-/home/navid/projects/faal}"
SITE_URL="${SITE_URL:-https://faal.navidam.ir/}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIST="$REPO_ROOT/client/dist"
APP_DEST="$DEST/app"

VERIFY=1
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --no-verify) VERIFY=0 ;;
    --dry-run) DRY_RUN=1 ;;
    *)
      echo "deploy: unknown argument '$arg'" >&2
      echo "usage: $0 [--no-verify] [--dry-run]" >&2
      exit 2
      ;;
  esac
done

# `set -euo pipefail` plus the guard below is the order of operations: a failed
# app sync stops the script before the root sync runs, so the site is never left
# with a new root page and a missing (or half-copied) app.
if [[ ! -f "$APP_DIST/index.html" ]]; then
  echo "deploy: $APP_DIST/index.html is missing; run 'make app-build' first" >&2
  exit 1
fi

RSYNC=(rsync -az --chmod=D755,F644)
[[ "$DRY_RUN" == "1" ]] && RSYNC+=(-n -v)

if [[ "$DRY_RUN" == "0" ]]; then
  echo "==> creating $HOST:$DEST"
  ssh "$HOST" "mkdir -p '$DEST' '$APP_DEST'"
else
  echo "==> dry run: nothing will be written to $HOST"
fi

# 1. The app. `client/dist` is its own tree and publishes to $DEST/app/ only.
#    --delete drops the hashed assets of the previous build.
echo "==> syncing $APP_DIST -> $HOST:$APP_DEST"
"${RSYNC[@]}" --delete "$APP_DIST/" "$HOST:$APP_DEST/"

# 2. The root page. Only public files leave this machine: docs, scripts, nginx
#    config, data, git metadata and the app's own sources stay in the repo.
#
#    --delete-excluded purges anything on the host that is now excluded (an old
#    leak, a stale /client/), and that is exactly why /app/ needs both an
#    exclude (never send it from here) and a protect rule (never delete the
#    tree the step above just published).
echo "==> syncing $REPO_ROOT -> $HOST:$DEST"
"${RSYNC[@]}" --delete --delete-excluded \
  --filter='protect /app/***' \
  --exclude='/app/' \
  --exclude='/assets/templates/' \
  --exclude='/client/' \
  --exclude='/review/' \
  --exclude='.git/' \
  --exclude='.gitignore' \
  --exclude='.editorconfig' \
  --exclude='.githooks/' \
  --exclude='.brana/' \
  --exclude='*.md' \
  --exclude='docs/' \
  --exclude='specs/' \
  --exclude='scripts/' \
  --exclude='deploy/' \
  --exclude='Makefile' \
  --exclude='*.log' \
  --exclude='.DS_Store' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='data/' \
  "$REPO_ROOT/" "$HOST:$DEST/"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "==> dry run: no transfer, no chmod, no verify"
  exit 0
fi

# The nginx worker (www-data) must be able to traverse the home directory path.
ssh "$HOST" "chmod o+x /home/navid 2>/dev/null || true"

echo "==> deployed $(date -u '+%Y-%m-%dT%H:%M:%SZ')"

if [[ "$VERIFY" == "1" ]]; then
  echo "==> verifying $SITE_URL"
  python3 "$REPO_ROOT/scripts/verify-live.py" "$SITE_URL"
fi
