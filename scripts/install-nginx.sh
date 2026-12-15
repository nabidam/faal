#!/usr/bin/env bash
# Install (or update) the nginx site for faal.navidam.ir on the "nl" host.
# Run from your laptop:  ./scripts/install-nginx.sh
# Requires sudo on the remote host (you will be prompted).
set -euo pipefail

HOST="${HOST:-nl}"
SITE="faal.navidam.ir"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> copying nginx config to $HOST"
scp "$REPO_ROOT/deploy/nginx/$SITE.conf" "$HOST:/tmp/$SITE.conf"

echo "==> installing and reloading nginx (sudo required)"
ssh -t "$HOST" "
  set -e
  sudo cp /tmp/$SITE.conf /etc/nginx/sites-available/$SITE &&
  sudo ln -sf /etc/nginx/sites-available/$SITE /etc/nginx/sites-enabled/$SITE &&
  sudo nginx -t &&
  sudo systemctl reload nginx &&
  echo 'nginx reloaded' &&
  sudo systemctl is-active nginx
"
