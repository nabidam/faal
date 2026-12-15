# Deploy & operations

## Host facts

| Item | Value |
| --- | --- |
| SSH alias | `nl` (user `navid`, port 22, key auth) |
| Hostname | `nl-green`, Ubuntu 24.04, nginx 1.24 |
| Public IP | `185.214.10.121` |
| Site root | `/home/navid/projects/faal` |
| Vhost | `/etc/nginx/sites-available/faal.navidam.ir` (symlinked into `sites-enabled/`) |
| Certificate | `/etc/letsencrypt/live/faal.navidam.ir/{fullchain,privkey}.pem` |
| ACME webroot | `/var/www/certbot` |
| Logs | `/var/log/nginx/faal.navidam.ir.{access,error}.log` |
| DNS | `A faal.navidam.ir → 185.214.10.121` |

`/home/navid` is `drwxr-x--x`, which lets `www-data` traverse it but not list it — exactly
what nginx needs. The deploy script re-applies `chmod o+x` defensively.

## Deploy the page

```bash
make deploy
```

What happens:

1. `ssh nl mkdir -p /home/navid/projects/faal`
2. `rsync -az --delete --chmod=D755,F644` of the public files only
   (`index.html`, `404.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `assets/`).
   Excluded: `.git/`, `docs/`, `scripts/`, `deploy/`, `*.md`, `Makefile`.
3. `curl` checks the page, robots, sitemap and og image over HTTPS.

Rollback: keep the previous release in git and re-run `make deploy` from that commit.
Static rsync means "previous commit == previous site", nothing else to undo.

## Install or change the vhost

```bash
make nginx
# equivalent, on the host:
# sudo cp /tmp/faal.navidam.ir.conf /etc/nginx/sites-available/faal.navidam.ir
# sudo ln -sf /etc/nginx/sites-available/faal.navidam.ir /etc/nginx/sites-enabled/faal.navidam.ir
# sudo nginx -t && sudo systemctl reload nginx
```

The vhosts on this box follow one shape: an HTTP block for the ACME challenge plus a
301 redirect, and an HTTPS block that either serves a static root (this site, `beshnow`)
or proxies to `127.0.0.1:PORT` (`harzad`). Follow it if you add a site.

### Headers and caching, and why

- `add_header` inherits **all or nothing**: a location that declares its own `add_header`
  loses the security headers from the server block. That is why the caching locations use
  `expires` and never `add_header`.
- `expires -1` on `index.html` → HTML revalidates, so a deploy is visible immediately.
- Fonts and images: 30 days. `assets/*` otherwise: 7 days.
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
sudo tail -n 50 /var/log/nginx/faal.navidam.ir.error.log
```

Expected: `200`, `content-type: text/html; charset=utf-8`, HSTS/CSP/`nosniff` present,
`cache-control: no-cache` on the HTML, `max-age=2592000` on fonts.

## Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on `/` | `www-data` cannot traverse `/home/navid` or read the file | `chmod o+x /home/navid`; files `644`, dirs `755` |
| 404 on `/assets/...` | wrong root or missing sync | check `root` and re-run `make deploy` |
| 502 (only after switching to the app) | `proxy_pass` target down | check the systemd unit, port, and `error.log` |
| cert warning in browser | stale cert / wrong `server_name` | `sudo certbot renew --dry-run`, check vhost |
| HTML change not visible | CDN/browser cache | HTML is `no-cache`; hard-reload and check `nginx -T` |

## Taking the page down

Do not delete the vhost. Either deploy a simple maintenance document to the same root, or
add `return 503;` with a styled error page. Removing the vhost would break renewals and
Search Console verification for the domain.
