#!/usr/bin/env bash
# Deploy the static site to the "nl" production host:
#
#   0. check the committed corpus (make corpus-check) and the built static shards
#   1. rsync client/dist/ -> $DEST/ (protecting /audio/***)
#   2. verify over HTTPS
#
#   ./scripts/deploy.sh              # sync, then verify over HTTPS
#   ./scripts/deploy.sh --no-verify  # sync only
#   ./scripts/deploy.sh --dry-run    # print checks and rsync; write nothing
#
# Env overrides: HOST (default: nl), DEST (default: /home/navid/projects/faal)
set -euo pipefail

HOST="${HOST:-nl}"
DEST="${DEST:-/home/navid/projects/faal}"
SITE_URL="${SITE_URL:-https://faal.navidam.ir/}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIST="$REPO_ROOT/client/dist"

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

if [[ "$DRY_RUN" == "1" ]]; then
  echo "==> dry run: nothing will be written to $HOST"
fi

# 0a. The committed corpus must match data/ (reviewed-only gate).
echo "==> checking the committed corpus (make corpus-check)"
make --no-print-directory -C "$REPO_ROOT" corpus-check

# 0b. Build-mode guard: `client/dist` must be the static-shards build with
#     generated ghazal pages, index, sitemap and data shards.
for required in \
  "$APP_DIST/index.html" \
  "$APP_DIST/ghazals/index.html" \
  "$APP_DIST/data/index.json" \
  "$APP_DIST/sitemap.xml"; do
  if [[ ! -f "$required" ]]; then
    echo "deploy: missing $required; run 'make app-build' first" >&2
    exit 1
  fi
done
if ! grep -rqF -- "/data/index.json" "$APP_DIST/_astro"; then
  echo "deploy: $APP_DIST/_astro carries no chunk naming /data/index.json" >&2
  echo "deploy: that is not the static-shards build. Run 'make app-build' (PUBLIC_CORPUS=static)." >&2
  exit 1
fi
echo "==> build mode: static shards (/data/index.json) found in $APP_DIST"

RSYNC=(rsync -az --chmod=D755,F644)
[[ "$DRY_RUN" == "1" ]] && RSYNC+=(-n -v)

if [[ "$DRY_RUN" == "0" ]]; then
  echo "==> creating $HOST:$DEST"
  ssh "$HOST" "mkdir -p '$DEST'"
fi

# 1. Sync client/dist -> $DEST/ with --delete, protecting the self-hosted audio tree.
echo "==> syncing $APP_DIST -> $HOST:$DEST"
"${RSYNC[@]}" --delete --delete-excluded \
  --filter='protect /audio/***' \
  "$APP_DIST/" "$HOST:$DEST/"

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
