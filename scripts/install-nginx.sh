#!/usr/bin/env bash
# Install (or update) the nginx site for faal.navidam.ir on the "nl" host.
# Run from your laptop:  ./scripts/install-nginx.sh  (or `make nginx`)
# Requires sudo on the remote host (you will be prompted).
#
# Two files travel: the vhost (sites-available) and the shared security-header
# snippet it includes. The snippet must land first — `nginx -t` fails on a
# missing include, and that failure is the point: nothing reloads unless both
# files installed and the config parses.
set -euo pipefail

HOST="${HOST:-nl}"
SITE="faal.navidam.ir"
SNIPPET="faal.navidam.ir.headers.conf"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NGINX_DIR="$REPO_ROOT/deploy/nginx"

echo "==> copying nginx config to $HOST"
scp "$NGINX_DIR/$SITE.conf" "$NGINX_DIR/snippets/$SNIPPET" "$HOST:/tmp/"

echo "==> installing and reloading nginx (sudo required)"
ssh -t "$HOST" "
  set -e
  sudo install -D -m 644 -o root -g root /tmp/$SNIPPET /etc/nginx/snippets/$SNIPPET &&
  sudo cp /tmp/$SITE.conf /etc/nginx/sites-available/$SITE &&
  sudo ln -sf /etc/nginx/sites-available/$SITE /etc/nginx/sites-enabled/$SITE &&
  sudo nginx -t &&
  sudo systemctl reload nginx &&
  echo 'nginx reloaded' &&
  sudo systemctl is-active nginx
"
