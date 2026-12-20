# Deploy & operations

## Host facts

| Item | Value |
| --- | --- |
| SSH alias | `nl` (user `navid`, port 22, key auth) |
| Hostname | `nl-green`, Ubuntu 24.04, nginx 1.24 |
| Public IP | `185.214.10.121` |
| Site root | `/home/navid/projects/faal` |
| App root | `/home/navid/projects/faal/app` (a copy of `client/dist`) |
| API root | `/home/navid/projects/faal/server` (the callable; published by the api sync) |
| API venv | `/home/navid/projects/faal/.venv` (`uv sync --frozen` from `uv.lock`) |
| API unit | `~/.config/systemd/user/faal-api.service` (from `deploy/systemd/faal-api.service`) |
| API listen | `127.0.0.1:8091`, loopback only; nginx proxies `/api/v1/` |
| Vhost | `/etc/nginx/sites-available/faal.navidam.ir` (symlinked into `sites-enabled/`) |
| Header snippet | `/etc/nginx/snippets/faal.navidam.ir.headers.conf` (included by the vhost) |
| Certificate | `/etc/letsencrypt/live/faal.navidam.ir/{fullchain,privkey}.pem` |
| ACME webroot | `/var/www/certbot` |
| Logs | `/var/log/nginx/faal.navidam.ir.{access,error}.log` |
| DNS | `A faal.navidam.ir → 185.214.10.121` |

`/home/navid` is `drwxr-x--x`, which lets `www-data` traverse it but not list it — exactly
what nginx needs. The deploy script re-applies `chmod o+x` defensively.

## Deploy the page, the app and the api

```bash
make server-corpus     # after a review batch: regenerate the committed corpus
make app-build         # client/dist must be the PUBLIC_CORPUS=http build
make deploy            # corpus check, guards, three syncs, restart, health poll, verify
./scripts/deploy.sh --dry-run    # print the guards and all three syncs; writes nothing
```

What happens, in order (R11: availability before freshness):

0. **Before any ssh:** `make server-corpus-check` (a stale or hand-edited corpus stops the
   run), then the build-mode guard — `client/dist/index.html` must exist and some chunk must
   name `/api/v1/draw`. That string is only in the `PUBLIC_CORPUS=http` build; a fixtures
   build is refused here, so it can never be published.
1. **The api.** The current `server/`, `pyproject.toml` and `uv.lock` are copied to
   `$DEST-prev` first, then `server/` →
   `$DEST/server/` (`--delete`, `__pycache__`/`*.pyc` excluded), then `pyproject.toml` and
   `uv.lock` → `$DEST/`. On the host: `uv sync --frozen`, then
   `uv run --frozen python -c 'import server.app'` proves the candidate (a refused corpus or
   a module that raises aborts with the running service untouched), then
   `systemctl --user restart faal-api`. No sudo. The deploy refuses up front if the unit is
   not installed (the one-time `make api-install`).
2. **The health polls.** 10 × 200 ms against `http://127.0.0.1:8091/api/v1/health`, then one
   request to the public door (`https://faal.navidam.ir/api/v1/health`) whose body must parse
   as the health JSON (`status: ok`, `schema: 1`). A service that did
   not come back, or a vhost that does not proxy `/api/` yet (run `make nginx`), aborts the
   run here, before any new app or root file is published. A failed `uv sync`, import proof,
   restart or poll restores the previous release from `$DEST-prev` (package, project file,
   lockfile, then `uv sync` and a restart) and re-polls once, saying whether the draw answers
   again; on success that copy is removed after the root sync.
3. **The app.** `rsync -az --delete client/dist/` → `$DEST/app/`. `--delete` drops the
   previous build's hashed assets.
4. **The root page.** `rsync -az --delete --delete-excluded` of the public files only
   (`index.html`, `404.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `assets/`),
   excluding `/client/`, `/app/`, `/server/`, `/.venv/`, `pyproject.toml`, `uv.lock`, `.git/`,
   `.githooks/`, `.brana/`, `docs/`, `specs/`, `scripts/`, `deploy/`, `data/`, `*.md`,
   `Makefile`, `.env*`. `--delete-excluded` deletes excluded files on the receiving side, so
   each tree an earlier step published (`/app/`, `/server/`, `/.venv/`, the two project files)
   also carries a `protect` rule. Without the protect rules the root sync would erase what
   step 1 and step 3 just published.
5. `chmod o+x /home/navid`, then `scripts/verify-live.py` over HTTPS: the root page and its
   `<head>` checksum, robots, sitemap, og image, the app's perimeter (`/app/` 200 with
   `noindex, nofollow`, `/app` 301, the app's CSS/JS and templates under the same CSP, a real
   404 for a missing `/app/_astro/…`), then the draw door: `/api/v1/health`, one draw shape
   with `no-store`, one `exclude` draw, and the bounded 26-request `429` trip plus recovery.

The vhost is not served from the repo: after changing `deploy/nginx/` run `make nginx`
(sudo) **before** `make deploy`, or the public-door poll stops the deploy. The vhost itself
denies `/server/`, `/.venv/`, `/pyproject.toml` and `/uv.lock` (they sit at the web root but
are never public), answers unknown `/api/` paths with the contract's JSON 404, and keeps
`/api/v1/` logs the **status only** (`log_format status_only '"$status"'` →
`/var/log/nginx/faal-api.access.log`, and again on the two `error_page` locations, because
that redirect inherits the server-level log). nginx also writes the request line and address
to the *error* log on a passed limit or a dead upstream, so that location sends its own
`error_log /var/log/nginx/faal-api.error.log crit` with `limit_req_log_level warn` /
`limit_conn_log_level warn`: the per-request lines are dropped, a real emergency is still
recorded. The plain-HTTP server logs nothing. No client address or `exclude` query is stored,
on a `200`, a `429` or a `503`. Those two files are nginx's, not the repo's: rotate them
with the rest of `/var/log/nginx`.

Rollback: keep the previous release in git and re-run `make deploy` from that commit — a
revert commit is the honest form, not a detached checkout. Rebuild first
(`make server-corpus && make app-build`), because deploy only syncs what is on disk. What
rolls back is what deploy owns: `server/` and the corpus, `pyproject.toml`/`uv.lock`, the
venv, a unit restart, `app/`, and the root files. The nginx vhost and the unit install are
not part of a deploy: roll those back with `make nginx` / `make api-install` from the old
commit. Static files and one read-only service mean there is no data to restore. `--no-verify`
skips only step 5.

## The API service

One entry point, shared by production, `make api-run` and every local gate:

```bash
uv run uvicorn server.app:app --host 127.0.0.1 --port 8091 --no-access-log
# env: FAAL_API_CORPUS=server/corpus.json  FAAL_API_INFLIGHT=8  FAAL_API_QUEUE_MS=250
```

Publish it with the api sync (`server/`, `pyproject.toml`, `uv.lock`) and `uv sync --frozen`;
run it in the foreground with `make api-run`. `deploy/systemd/faal-api.service` is the user
unit: `Restart=always`, `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=strict`,
`ProtectHome=read-only`, `MemoryMax=256M`, `TasksMax=64`, loopback only.

Install it once with `make api-install` (`scripts/install-api.sh`): it copies the unit to
`$HOST:~/.config/systemd/user/` over ssh (the unit runs on the host, so the laptop never
installs it locally), reloads that user manager, enables the unit, and reports lingering —
the one sudo step (`sudo loginctl enable-linger navid`) is left to the operator. It does not
start the unit until the deployed repo has a `.venv`; `make deploy` creates it and restarts
the unit. Deploy never installs the unit silently; without it, it stops and names this
command.

Operator surface:

```bash
systemctl --user {status,restart,stop} faal-api
journalctl --user -u faal-api -n 50           # one boot line: corpus date, published count; no client address, no query
curl -s http://127.0.0.1:8091/api/v1/health   # {"status":"ok","schema":1,"corpus":"…","published":N}
make api-install                              # unit -> $HOST:~/.config/systemd/user (ssh, no sudo)
make api-run                                  # the same entry point in the foreground
```

The service's only log is its journal: one boot line names the corpus date and the published
count, and nothing carries a client address or a query string (`--no-access-log`; nginx sends
no `X-Forwarded-For`). `make verify-server` is the local gate; `make verify` checks the
deployed door.

nginx is the public door and the first limit: `api_ip` 60r/m per address (burst 20) and
`api_global` 50r/s (burst 100); `limit_conn` 10 per address / 100 overall. A refused request
is JSON with `no-store`: `429 {"error":{"code":"rate_limited",…}}` with `Retry-After: 2`, or
`503 {"error":{"code":"unavailable",…}}` for a dead or timed-out upstream. Only `GET`/`HEAD`
reach the service (`limit_except`).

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
301 redirect, and an HTTPS block that serves a static root (`beshnow`, and this site except
`/api/v1/`) or proxies to `127.0.0.1:PORT` (`harzad`, and this site's draw service). Follow
it if you add a site.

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
  root sync's `--delete` is what retires the old names. The doorway clip is one of these:
  it is imported from `client/src/assets/media/`, so Vite hashes it
  (`/app/_astro/doorway.<hash>.mp4`) and a re-encode lands on a new URL instead of hiding
  behind a year of cache.
- `/app/assets/` holds the app's unhashed images (the doorway poster, the page still):
  7 days via `expires`, because their names do not change and `immutable` would be a lie.
- `/app/templates/` is runtime data: the manifest JSON is `no-cache` (a template added to
  `dist` appears without a rebuild), the previews are 1 hour.
- `/app` answers 301 to `/app/`; an unknown path under `/app/` is a 404, never the root
  page as HTML.
- `/api/v1/` answers `no-store` on every response, proxied or refused. The location includes
  the header snippet again (its `add_header` would otherwise cancel the server set) and sets
  `expires off` so no inherited `Cache-Control` is added on top.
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
curl -s  https://faal.navidam.ir/api/v1/health       # {"status":"ok",…} no-store
systemctl --user status faal-api
journalctl --user -u faal-api -n 50
sudo tail -n 50 /var/log/nginx/faal.navidam.ir.error.log
```

Expected: `200`, `content-type: text/html; charset=utf-8`, HSTS/CSP/`nosniff` present,
`cache-control: no-cache` on the HTML, `max-age=2592000` on fonts, `max-age=604800` on
`/app/assets/media/*`, `immutable` on `/app/_astro/*` (the doorway clip included), the same
CSP on the app's assets as on `/app/`, `404` on a missing `/app/_astro/…`, and on
`/api/v1/*` `200` JSON with `cache-control: no-store` (or the contract's `429`/`503` bodies
when limited or down).

## Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on `/` | `www-data` cannot traverse `/home/navid` or read the file | `chmod o+x /home/navid`; files `644`, dirs `755` |
| 404 on `/assets/...` | wrong root or missing sync | check `root` and re-run `make deploy` |
| 404 on `/app/_astro/...` | the app was never deployed, or the old build's hashes are gone | `make app-build`, then `make deploy` (the app sync still precedes the root sync) |
| app missing after a deploy | the root sync lost its `protect /app/***` rule, so `--delete-excluded` removed `/app/` | re-run `make deploy` from this commit; never drop the protect rule |
| deploy stops: `faal-api.service is not installed` | the one-time unit step was never run on this host | `make api-install` once, then `make deploy` again |
| deploy stops: `no chunk naming /api/v1/draw` | `client/dist` is the fixtures build | `make app-build` (`PUBLIC_CORPUS=http`), then deploy |
| 503 on `/api/v1/draw` | unit stopped, failed, or the venv/corpus is missing | `systemctl --user status faal-api`; `journalctl --user -u faal-api -n 50`; `make api-run` |
| 429 on `/api/v1/draw` | the per-address limiter engaged (burst 20) | expected under a flood; wait `Retry-After` (2 s) and draw again |
| 502 on `/api/v1/*` | `proxy_pass` target dead and `error_page` not reached | check the unit and `error.log`; the vhost is expected to answer 503 |
| cert warning in browser | stale cert / wrong `server_name` | `sudo certbot renew --dry-run`, check vhost |
| HTML change not visible | CDN/browser cache | HTML is `no-cache`; hard-reload and check `nginx -T` |

## Taking the page down

Do not delete the vhost. Either deploy a simple maintenance document to the same root, or
add `return 503;` with a styled error page. Removing the vhost would break renewals and
Search Console verification for the domain.
