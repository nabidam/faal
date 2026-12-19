#!/usr/bin/env bash
# Install the faal API's systemd *user* unit on the host that runs it.
#
#   make api-install              ./scripts/install-api.sh
#   ./scripts/install-api.sh --dry-run
#   HOST=myhost ./scripts/install-api.sh
#
# The unit starts `uv run uvicorn server.app:app` from the deployed repo root,
# so it belongs on the host, not on the laptop: this script copies
# deploy/systemd/faal-api.service to $HOST:~/.config/systemd/user/, reloads the
# user manager and enables it. No sudo: a user unit is installed by the user
# (`systemctl --user`), and lingering — the one privileged step — is checked and
# reported, never run from here.
#
# The venv is `make deploy`'s job. Without it the unit is installed and enabled
# but does not start; the first deploy creates the venv and restarts it. It
# never touches nginx: the vhost is `make nginx`, a separate sudo step owned by
# scripts/install-nginx.sh.
set -euo pipefail

HOST="${HOST:-nl}"
DEST="${DEST:-/home/navid/projects/faal}"
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
UNIT_SRC="$ROOT/deploy/systemd/faal-api.service"
UNIT_NAME="faal-api.service"
UNIT_DST="~/.config/systemd/user/$UNIT_NAME"
REMOTE_TMP="/tmp/$UNIT_NAME"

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

echo "install-api: $UNIT_NAME -> $HOST:$UNIT_DST"
if ((dry_run)); then
    echo "would: scp $UNIT_SRC $HOST:$REMOTE_TMP"
    echo "would: ssh $HOST 'install -D -m 644 $REMOTE_TMP $UNIT_DST'"
    echo "would: ssh $HOST 'systemctl --user daemon-reload; systemctl --user enable $UNIT_NAME'"
    echo "install-api: dry run; nothing was written"
    exit 0
fi

scp -q "$UNIT_SRC" "$HOST:$REMOTE_TMP"
ssh "$HOST" "
    set -e
    install -D -m 644 '$REMOTE_TMP' \"\$HOME/.config/systemd/user/$UNIT_NAME\"
    rm -f '$REMOTE_TMP'
    systemctl --user daemon-reload
    systemctl --user enable '$UNIT_NAME' >/dev/null
    echo 'install-api: installed and enabled on' \"\$(hostname)\"
"

# Lingering keeps the unit alive with no session logged in. It is the one step
# that needs sudo, so it is reported, never run here.
linger=$(ssh "$HOST" "loginctl show-user \$(id -u) -p Linger --value" 2>/dev/null || true)
if [[ "$linger" == "yes" ]]; then
    echo "install-api: linger already enabled"
else
    echo "install-api: linger is off; run once on $HOST: sudo loginctl enable-linger \$USER" >&2
fi

if ssh "$HOST" "test -x '$DEST/.venv/bin/uvicorn'"; then
    ssh "$HOST" 'export XDG_RUNTIME_DIR="/run/user/$(id -u)"; systemctl --user restart faal-api'
    echo "install-api: $UNIT_NAME is running on 127.0.0.1:8091"
    echo "  systemctl --user status $UNIT_NAME"
    echo "  curl -s http://127.0.0.1:8091/api/v1/health"
else
    echo "install-api: the unit is installed and enabled, but not started:"
    echo "  the deployed repo has no .venv yet. Run 'make deploy'; it creates the venv"
    echo "  and restarts the unit, and its health poll proves the door."
fi
