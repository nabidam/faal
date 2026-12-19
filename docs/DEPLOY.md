# Deploy & operations

## Host facts

| Item | Value |
| --- | --- |
| SSH alias | `nl` (user `navid`, port 22, key auth) |
| Hostname | `nl-green`, Ubuntu 24.04, nginx 1.24 |
| Public IP | `185.214.10.121` |
| Site root | `/home/navid/projects/faal` |
| App root | `/home/navid/projects/faal/app` (a copy of `client/dist`) |
| Vhost | `/etc/nginx/sites-available/faal.navidam.ir` (symlinked into `sites-enabled/`) |
| Header snippet | `/etc/nginx/snippets/faal.navidam.ir.headers.conf` (included by the vhost) |
| Certificate | `/etc/letsencrypt/live/faal.navidam.ir/{fullchain,privkey}.pem` |
| ACME webroot | `/var/www/certbot` |
| Logs | `/var/log/nginx/faal.navidam.ir.{access,error}.log` |
| DNS | `A faal.navidam.ir → 185.214.10.121` |

`/home/navid` is `drwxr-x--x`, which lets `www-data` traverse it but not list it — exactly
what nginx needs. The deploy script re-applies `chmod o+x` defensively.

## Deploy the page and the app

```bash
make app-build         # client/dist must exist; the script refuses to run without it
make deploy            # both syncs, in this order, then the live check
./scripts/deploy.sh --dry-run    # print what both syncs would change; writes nothing
```

What happens, in order:

1. `ssh nl mkdir -p /home/navid/projects/faal /home/navid/projects/faal/app`
2. `rsync -az --delete` of `client/dist/` → `/home/navid/projects/faal/app/`. `--delete`
   drops the previous build's hashed assets. This runs **first**; `set -euo pipefail` plus
   a guard on `client/dist/index.html` mean a failure here aborts the whole deploy, so the
   site is never left with a new root page and no app.
3. `rsync -az --delete --delete-excluded` of the public files only (`index.html`,
   `404.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `assets/`), excluding
   `/client/`, `/app/`, `.git/`, `.githooks/`, `.brana/`, `docs/`, `specs/`, `scripts/`,
   `deploy/`, `data/`, `*.md`, `Makefile`, `.env*`.
   `/app/` also carries `--filter='protect /app/***'`: `--delete-excluded` deletes excluded
   files on the receiving side, so without the protect rule the root sync would erase the
   app step 2 just published.
4. `chmod o+x /home/navid`, then `scripts/verify-live.py` over HTTPS: the root page and its
   `<head>` checksum, robots, sitemap, og image, and the app's perimeter (`/app/` 200 with
   `noindex, nofollow`, `/app` 301, the app's CSS/JS and templates under the same CSP, a
   real 404 for a missing `/app/_astro/…`).

Rollback: keep the previous release in git and re-run `make deploy` from that commit.
Static rsync means "previous commit == previous site", nothing else to undo. `--no-verify`
skips only step 4.

## Install or change the vhost

```bash
make nginx
# equivalent, on the host:
# sudo install -D -m 644 /tmp/faal.navidam.ir.headers.conf /etc/nginx/snippets/faal.navidam.ir.headers.conf
# sudo cp /tmp/faal.navidam.ir.conf /etc/nginx/sites-available/faal.navidam.ir
# sudo ln -sf /etc/nginx/sites-available/faal.navidam.ir /etc/nginx/sites-enabled/faal.navidam.ir
# sudo nginx -t && sudo systemctl reload nginx
```

`make nginx` ships two files — the vhost and the header snippet it includes — and runs
`nginx -t` before the reload, so a missing snippet fails the reload instead of taking the
site down.

The vhosts on this box follow one shape: an HTTP block for the ACME challenge plus a
301 redirect, and an HTTPS block that either serves a static root (this site, `beshnow`)
or proxies to `127.0.0.1:PORT` (`harzad`). Follow it if you add a site.

### Headers and caching, and why

- `add_header` inherits **all or nothing**: a location that declares its own `add_header`
  loses the security headers from the server block. The header set therefore lives in
  `deploy/nginx/snippets/faal.navidam.ir.headers.conf`; locations that need a header
  include that file again (`/app/_astro/` does, for its `immutable` Cache-Control).
- `expires -1` on HTML → it revalidates, so a deploy is visible immediately. That covers
  `/` and `/app/` (the app's `location /app/` sets `expires -1` explicitly).
- Fonts and images: 30 days. `assets/*` otherwise: 7 days.
- `/app/_astro/` holds hash-named build files: `expires off` plus
  `Cache-Control: public, max-age=31536000, immutable`. A new build renames them, so the
  root sync's `--delete` is what retires the old names.
- `/app/templates/` is runtime data: the manifest JSON is `no-cache` (a template added to
  `dist` appears without a rebuild), the previews are 1 hour.
- `/app` answers 301 to `/app/`; an unknown path under `/app/` is a 404, never the root
  page as HTML.
- HSTS is one year without `preload` (safe to remove, no preload list exposure).
- CSP is strict: `default-src 'self'`, no inline scripts, no inline styles, no third-party
  origins. The JSON-LD block is data, not executable script, and stays valid under it.

## TLS

The certificate was originally issued with `authenticator = standalone`, which cannot renew
while nginx owns port 80. The renewal config was switched to the shared webroot and verified
with a dry run (backup kept at `/etc/letsencrypt/renewal/faal.navidam.ir.conf.bak`):

```bash
sudo certbot renew --dry-run          # verify the renewal path
systemctl list-timers | grep certbot  # snap timer on this host
```

If the ACME location is ever removed from the HTTP block, renewal will fail. Keep it. When
adding another site on this host, use the same `webroot` authenticator with
`-w /var/www/certbot` so renewals never need to stop nginx.

## Health checks

```bash
make verify
curl -sI https://faal.navidam.ir/ | sed -n '1,20p'   # status + headers
curl -s  https://faal.navidam.ir/robots.txt
curl -sI https://faal.navidam.ir/app  | sed -n '1,3p'   # 301 -> /app/
curl -s  https://faal.navidam.ir/app/ | grep -o 'name="robots"[^>]*'  # noindex, nofollow
sudo tail -n 50 /var/log/nginx/faal.navidam.ir.error.log
```

Expected: `200`, `content-type: text/html; charset=utf-8`, HSTS/CSP/`nosniff` present,
`cache-control: no-cache` on the HTML, `max-age=2592000` on fonts, `immutable` on
`/app/_astro/*`, the same CSP on the app's assets as on `/app/`, and `404` on a missing
`/app/_astro/…`.

## Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on `/` | `www-data` cannot traverse `/home/navid` or read the file | `chmod o+x /home/navid`; files `644`, dirs `755` |
| 404 on `/assets/...` | wrong root or missing sync | check `root` and re-run `make deploy` |
| 404 on `/app/_astro/...` | the app was never deployed, or the old build's hashes are gone | `make app-build`, then `make deploy` (the app sync runs first) |
| app missing after a deploy | the root sync lost its `protect /app/***` rule, so `--delete-excluded` removed `/app/` | re-run `make deploy` from this commit; never drop the protect rule |
| 502 | `proxy_pass` site with a dead target (`harzad`), not this one — `faal` is static | check the systemd unit, port, and `error.log` |
| cert warning in browser | stale cert / wrong `server_name` | `sudo certbot renew --dry-run`, check vhost |
| HTML change not visible | CDN/browser cache | HTML is `no-cache`; hard-reload and check `nginx -T` |

## Taking the page down

Do not delete the vhost. Either deploy a simple maintenance document to the same root, or
add `return 503;` with a styled error page. Removing the vhost would break renewals and
Search Console verification for the domain.
