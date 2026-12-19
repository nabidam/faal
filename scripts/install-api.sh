#!/usr/bin/env bash
# Install the faal API's systemd *user* unit and enable it.
#
#   make api-install              ./scripts/install-api.sh
#   ./scripts/install-api.sh --dry-run
#
# It copies deploy/systemd/faal-api.service to ~/.config/systemd/user/, reloads
# the user manager, enables lingering once for the current user (the one step
# that needs sudo), enables the unit and restarts it so the new file takes
# effect. It never touches nginx: the vhost is `make nginx`, a separate sudo
# step owned by scripts/install-nginx.sh.
#
# The unit starts `uv run uvicorn server.app:app` from the repo root, so the venv
# must exist first (`make api-setup` / `make deploy`). Without it the script
# installs and enables the unit but does not start it.
set -euo pipefail

ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
UNIT_SRC="$ROOT/deploy/systemd/faal-api.service"
UNIT_NAME="faal-api.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_DST="$UNIT_DIR/$UNIT_NAME"

dry_run=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --dry-run)
            dry_run=1
            shift
            ;;
        -h | --help)
            sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        *)
            echo "install-api: unknown argument: $1" >&2
            exit 2
            ;;
    esac
done

if [[ ! -f "$UNIT_SRC" ]]; then
    echo "install-api: $UNIT_SRC is missing; run from a checkout of the repo" >&2
    exit 1
fi

run() {
    if ((dry_run)); then
        printf 'would:'
        printf ' %q' "$@"
        printf '\n'
    else
        "$@"
    fi
}

echo "install-api: $UNIT_NAME -> $UNIT_DST"
run install -D -m 0644 "$UNIT_SRC" "$UNIT_DST"
run systemctl --user daemon-reload

# Lingering keeps the unit alive when no session is logged in. Enable it once.
linger=$(loginctl show-user "$USER" -p Linger --value 2>/dev/null || true)
if [[ "$linger" == "yes" ]]; then
    echo "install-api: linger already enabled for $USER"
else
    run sudo loginctl enable-linger "$USER"
fi

run systemctl --user enable "$UNIT_NAME"

if ((dry_run)); then
    echo "install-api: dry run; nothing was written"
    exit 0
fi

if [[ -x "$ROOT/.venv/bin/uvicorn" ]]; then
    systemctl --user restart "$UNIT_NAME"
    echo "install-api: $UNIT_NAME is running on 127.0.0.1:8091"
    echo "  systemctl --user status $UNIT_NAME"
    echo "  curl -s http://127.0.0.1:8091/api/v1/health"
else
    echo "install-api: the unit is installed and enabled, but not started:" >&2
    echo "  $ROOT/.venv is missing. Run 'make api-setup' (and 'make deploy') first," >&2
    echo "  then: systemctl --user restart $UNIT_NAME" >&2
    exit 1
fi
