#!/usr/bin/env bash
# Deploy the site to the "nl" production host, in a fixed order:
#
#   0. the committed corpus (make server-corpus-check) and the build mode
#   1. the api        server/ + pyproject.toml + uv.lock -> $DEST
#   2. the app        client/dist -> $DEST/app/
#   3. the root page  the repo root -> $DEST (server/ and .venv/ protected)
#
# The order is the availability rule (R11): the service is refreshed, `uv sync`
# runs and a health poll answers before any new app is published, so a failed
# api step never leaves a new app pointing at a dead service. Any failed step
# stops the run before the next sync.
#
#   ./scripts/deploy.sh              # sync, then verify over HTTPS
#   ./scripts/deploy.sh --no-verify  # sync only
#   ./scripts/deploy.sh --dry-run    # print the guard and all three syncs; write nothing
#
# Env overrides: HOST (default: nl), DEST (default: /home/navid/projects/faal)
set -euo pipefail

HOST="${HOST:-nl}"
DEST="${DEST:-/home/navid/projects/faal}"
SITE_URL="${SITE_URL:-https://faal.navidam.ir/}"
API_HEALTH="http://127.0.0.1:8091/api/v1/health"
HEALTH_TRIES=10
HEALTH_SLEEP=0.2

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIST="$REPO_ROOT/client/dist"
APP_DEST="$DEST/app"
# The one string that proves `client/dist` is the HTTP-adapter build (R9). A
# fixtures build has no reachable reference to the adapter, so the chunk that
# names it is absent and the deploy refuses to publish an app that would draw
# from 30 fixtures while a service waits behind it.
DRAW_PATH="/api/v1/draw"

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

# 0a. The corpus is generated (make server-corpus) and committed; a stale or
#     malformed file is refused here, before anything leaves this machine.
echo "==> checking the committed corpus (make server-corpus-check)"
make --no-print-directory -C "$REPO_ROOT" server-corpus-check

# 0b. The build-mode guard (R9): `client/dist` must be the HTTP-adapter build.
#     It runs before any sync and before any ssh, so a fixtures dist can never
#     be published.
if [[ ! -f "$APP_DIST/index.html" ]]; then
  echo "deploy: $APP_DIST/index.html is missing; run 'make app-build' first" >&2
  exit 1
fi
if ! grep -rqF -- "$DRAW_PATH" "$APP_DIST"; then
  echo "deploy: $APP_DIST carries no chunk naming $DRAW_PATH" >&2
  echo "deploy: that is the fixtures build. Run 'make app-build' (PUBLIC_CORPUS=http);" >&2
  echo "deploy: 'make app-build-fixtures' is the suites' build and must not be deployed." >&2
  exit 1
fi
echo "==> build mode: $DRAW_PATH found in $APP_DIST"

RSYNC=(rsync -az --chmod=D755,F644)
[[ "$DRY_RUN" == "1" ]] && RSYNC+=(-n -v)

if [[ "$DRY_RUN" == "0" ]]; then
  echo "==> creating $HOST:$DEST"
  ssh "$HOST" "mkdir -p '$DEST' '$APP_DEST'"

  # The unit is a documented one-time operator step (`make api-install`, which
  # needs sudo for linger). Deploy never installs it silently: without it the
  # restart below would fail halfway, so refuse up front with the one command
  # that fixes it.
  echo "==> confirming the unit is installed on $HOST"
  if ! ssh "$HOST" 'test -f "$HOME/.config/systemd/user/faal-api.service"'; then
    echo "deploy: faal-api.service is not installed on $HOST" >&2
    echo "deploy: run 'make api-install' once on that host, then deploy again" >&2
    exit 1
  fi
fi

# 1. The api. `server/` (the callable and the generated corpus), the project
#    file and the lockfile — nothing else, and no data/ (the divan and the
#    review sheets stay in the repo).
echo "==> syncing the api -> $HOST:$DEST"
"${RSYNC[@]}" --delete --delete-excluded \
  --exclude='__pycache__/' \
  --exclude='*.pyc' \
  "$REPO_ROOT/server/" "$HOST:$DEST/server/"
"${RSYNC[@]}" "$REPO_ROOT/pyproject.toml" "$REPO_ROOT/uv.lock" "$HOST:$DEST/"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "==> would: (cd $DEST && uv sync --frozen) on $HOST"
  echo "==> would: systemctl --user restart faal-api on $HOST"
  echo "==> would: poll $API_HEALTH ($HEALTH_TRIES x ${HEALTH_SLEEP}s)"
else
  # Same lockfile, same venv pattern as `make api-setup`; --frozen never
  # resolves a new version. ~/.local/bin is where the host's uv lives and a
  # non-login ssh may not have it on PATH.
  echo "==> uv sync --frozen in $HOST:$DEST"
  ssh "$HOST" "export PATH=\"\$HOME/.local/bin:\$PATH\"; cd '$DEST' && uv sync --frozen"

  echo "==> restarting faal-api on $HOST"
  # A non-login ssh may not have XDG_RUNTIME_DIR set; the user manager's bus
  # lives at /run/user/<uid>/bus, so point systemctl at it explicitly.
  ssh "$HOST" 'export XDG_RUNTIME_DIR="/run/user/$(id -u)"; systemctl --user restart faal-api'

  # The health poll gates the app/root syncs: a new app must never be published
  # over a service that did not come back (R11).
  echo "==> polling $API_HEALTH on $HOST ($HEALTH_TRIES x ${HEALTH_SLEEP}s)"
  if ! ssh "$HOST" "for _ in \$(seq 1 $HEALTH_TRIES); do
      if curl -fsS --max-time 0.5 --connect-timeout 0.2 '$API_HEALTH' >/dev/null 2>&1; then
        exit 0
      fi
      sleep $HEALTH_SLEEP
    done
    exit 1"; then
    echo "deploy: the api did not answer $API_HEALTH" >&2
    echo "deploy: journalctl --user -u faal-api -n 50 on $HOST; nothing else was synced" >&2
    exit 1
  fi
  echo "==> api healthy"
fi

# 2. The app. `client/dist` is its own tree and publishes to $DEST/app/ only.
#    --delete drops the hashed assets of the previous build.
echo "==> syncing $APP_DIST -> $HOST:$APP_DEST"
"${RSYNC[@]}" --delete "$APP_DIST/" "$HOST:$APP_DEST/"

# 3. The root page. Only public files leave this machine: docs, scripts, nginx
#    config, data, git metadata, the server tree and the app's own sources stay
#    in the repo.
#
#    --delete-excluded purges anything on the host that is now excluded (an old
#    leak, a stale /client/), and that is exactly why the trees the earlier
#    steps publish need both an exclude (never send them from here) and a
#    protect rule (never delete what step 1 or 2 just published).
echo "==> syncing $REPO_ROOT -> $HOST:$DEST"
"${RSYNC[@]}" --delete --delete-excluded \
  --filter='protect /app/***' \
  --filter='protect /server/***' \
  --filter='protect /.venv/***' \
  --filter='protect /pyproject.toml' \
  --filter='protect /uv.lock' \
  --exclude='/app/' \
  --exclude='/server/' \
  --exclude='/.venv/' \
  --exclude='/pyproject.toml' \
  --exclude='/uv.lock' \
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
  echo "==> dry run: no transfer, no chmod, no restart, no verify"
  exit 0
fi

# The nginx worker (www-data) must be able to traverse the home directory path.
ssh "$HOST" "chmod o+x /home/navid 2>/dev/null || true"

echo "==> deployed $(date -u '+%Y-%m-%dT%H:%M:%SZ')"

if [[ "$VERIFY" == "1" ]]; then
  echo "==> verifying $SITE_URL"
  python3 "$REPO_ROOT/scripts/verify-live.py" "$SITE_URL"
fi
