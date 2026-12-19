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
PUBLIC_HEALTH="${SITE_URL%/}/api/v1/health"
HEALTH_TRIES=10
HEALTH_SLEEP=0.2
# The previous `server/` tree, kept beside $DEST (never under the web root) so a
# failed boot or poll can put the old service back instead of leaving the draw
# dead until a human notices.
PREV="${DEST%/}-prev"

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
#    review sheets stay in the repo). The previous tree is copied aside first,
#    so a candidate that cannot boot is rolled back, not left half-deployed.
echo "==> keeping the previous api in $HOST:$PREV"
HAD_PREV=0
if ssh "$HOST" "test -d '$DEST/server'"; then
  HAD_PREV=1
fi
if [[ "$DRY_RUN" == "1" ]]; then
  echo "==> would: copy $DEST/server, pyproject.toml and uv.lock -> $PREV on $HOST"
else
  # The whole release the rollback has to put back, not just the package: the
  # loopback poll below reads a service built from all three. A copy that fails
  # is fatal — a rollback copy that is silently absent is worse than no deploy.
  if ! ssh "$HOST" "set -e; rm -rf '$PREV'; mkdir -p '$PREV'; \
    if [ -d '$DEST/server' ]; then cp -a '$DEST/server' '$PREV/server'; fi; \
    for f in pyproject.toml uv.lock; do \
      if [ -f '$DEST'/\$f ]; then cp -a '$DEST'/\$f '$PREV'/\$f; fi; \
    done"; then
    echo "deploy: could not copy the previous release to $PREV; nothing was synced" >&2
    exit 1
  fi
  if [[ "$HAD_PREV" == "1" ]] && ! ssh "$HOST" "test -d '$PREV/server'"; then
    echo "deploy: the previous copy at $PREV is incomplete; nothing was synced" >&2
    exit 1
  fi
fi
echo "==> syncing the api -> $HOST:$DEST"
"${RSYNC[@]}" --delete --delete-excluded \
  --exclude='__pycache__/' \
  --exclude='*.pyc' \
  "$REPO_ROOT/server/" "$HOST:$DEST/server/"
"${RSYNC[@]}" "$REPO_ROOT/pyproject.toml" "$REPO_ROOT/uv.lock" "$HOST:$DEST/"

restore_api() {
  # Put the previous release back — package, project file and lockfile, then the
  # venv those name — restart it, and say out loud what actually happened. Best
  # effort: a rollback that itself fails must not look like a pass, and a first
  # deploy has nothing to restore at all.
  local outcome rc=0
  outcome="$(ssh "$HOST" "set -e; export XDG_RUNTIME_DIR=\"/run/user/\$(id -u)\"; \
    export PATH=\"\$HOME/.local/bin:\$PATH\"; \
    if [ ! -d '$PREV/server' ]; then echo none; exit 0; fi; \
    rm -rf '$DEST/server'; mv '$PREV/server' '$DEST/server'; \
    for f in pyproject.toml uv.lock; do \
      if [ -f '$PREV'/\$f ]; then mv '$PREV'/\$f '$DEST'/\$f; fi; \
    done; \
    cd '$DEST' && uv sync --frozen >/dev/null 2>&1; \
    systemctl --user restart faal-api >/dev/null 2>&1 || true; echo restored")" || rc=$?
  if [[ "$outcome" == "none" && "$rc" -eq 0 ]]; then
    echo "deploy: there was no previous release to restore; the api needs a manual start" >&2
    return 0
  fi
  if [[ "$rc" -ne 0 || "$outcome" != "restored" ]]; then
    echo "deploy: the rollback itself failed (ssh exit $rc); the api is down, see 'make api-run'" >&2
    return 1
  fi
  if ssh "$HOST" "for _ in \$(seq 1 $HEALTH_TRIES); do
      if curl -fsS --max-time 0.5 --connect-timeout 0.2 '$API_HEALTH' >/dev/null 2>&1; then
        exit 0
      fi
      sleep $HEALTH_SLEEP
    done
    exit 1"; then
    echo "deploy: the previous api is restored and answering" >&2
  else
    echo "deploy: the previous api was restored but does not answer; see 'make api-run'" >&2
  fi
}

if [[ "$DRY_RUN" == "1" ]]; then
  echo "==> would: (cd $DEST && uv sync --frozen) on $HOST"
  echo "==> would: prove the candidate imports (uv run python -c 'import server.app')"
  echo "==> would: systemctl --user restart faal-api on $HOST"
  echo "==> would: poll $API_HEALTH ($HEALTH_TRIES x ${HEALTH_SLEEP}s)"
  echo "==> would: poll the public door $PUBLIC_HEALTH (nginx must already proxy /api/)"
else
  # Same lockfile, same venv pattern as `make api-setup`; --frozen never
  # resolves a new version. ~/.local/bin is where the host's uv lives and a
  # non-login ssh may not have it on PATH.
  echo "==> uv sync --frozen in $HOST:$DEST"
  if ! ssh "$HOST" "export PATH=\"\$HOME/.local/bin:\$PATH\"; cd '$DEST' && uv sync --frozen"; then
    echo "deploy: uv sync --frozen failed; the running service was not restarted" >&2
    restore_api
    exit 1
  fi

  # Prove the candidate before it replaces the running one: a corpus the loader
  # refuses or a module that raises fails here, with the old service untouched.
  echo "==> proving the candidate imports on $HOST"
  if ! ssh "$HOST" "export PATH=\"\$HOME/.local/bin:\$PATH\"; cd '$DEST' && uv run --frozen python -c 'import server.app'"; then
    echo "deploy: the new server tree cannot import; restoring the previous one" >&2
    restore_api
    exit 1
  fi

  echo "==> restarting faal-api on $HOST"
  # A non-login ssh may not have XDG_RUNTIME_DIR set; the user manager's bus
  # lives at /run/user/<uid>/bus, so point systemctl at it explicitly.
  if ! ssh "$HOST" 'export XDG_RUNTIME_DIR="/run/user/$(id -u)"; systemctl --user restart faal-api'; then
    echo "deploy: systemctl --user restart faal-api failed on $HOST" >&2
    restore_api
    exit 1
  fi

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
    echo "deploy: journalctl --user -u faal-api -n 50 on $HOST; restoring the previous api" >&2
    restore_api
    exit 1
  fi
  echo "==> api healthy on loopback"

  # The public door is the one a reader sees. A vhost that predates the /api/
  # location answers HTML here — stop before the HTTP-adapter app is published
  # against it (`make nginx` is the fix, and it needs sudo, so it is the
  # operator's step).
  echo "==> checking the public door $PUBLIC_HEALTH"
  # A body check, not a status check: a vhost without the /api/ location serves
  # the root page's own HTML 404/200 here, and that must not pass. Captured to a
  # variable so `pipefail` does not read grep's early exit as curl's failure.
  door_body="$(curl -fsS --max-time 3 "$PUBLIC_HEALTH" 2>/dev/null || true)"
  if [[ -z "$door_body" ]]; then
    echo "deploy: $PUBLIC_HEALTH answered nothing (TLS or network failure, not a vhost problem)" >&2
    exit 1
  fi
  if ! printf '%s' "$door_body" | python3 -c 'import json, sys
try:
    health = json.load(sys.stdin)
except ValueError:
    sys.exit(1)
sys.exit(0 if isinstance(health, dict) and health.get("status") == "ok" and health.get("schema") == 1 else 1)'; then
    echo "deploy: $PUBLIC_HEALTH did not answer the health JSON; the vhost does not proxy /api/ yet" >&2
    echo "deploy: run 'make nginx' on $HOST, then deploy again" >&2
    exit 1
  fi
  echo "==> public door healthy"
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
  echo "==> would: remove the previous api $PREV on $HOST"
  echo "==> dry run: no transfer, no chmod, no restart, no verify"
  exit 0
fi

# The new api is healthy and the app/root syncs succeeded: the rollback copy is
# no longer needed.
ssh "$HOST" "rm -rf '$PREV'" || echo "deploy: could not remove $PREV; it is outside the web root" >&2

# The nginx worker (www-data) must be able to traverse the home directory path.
ssh "$HOST" "chmod o+x /home/navid 2>/dev/null || true"

echo "==> deployed $(date -u '+%Y-%m-%dT%H:%M:%SZ')"

if [[ "$VERIFY" == "1" ]]; then
  echo "==> verifying $SITE_URL"
  python3 "$REPO_ROOT/scripts/verify-live.py" "$SITE_URL"
fi
