# 002-server — the draw endpoint, its limits, and its deploy

> **Change of direction, 2026-12-20.** The app now runs at `/` and is indexable; `/app/…`
> answers 301 to `/`. Read `/app/` below as `/`, and `GET /app/` as `GET /` (now 301). The
> draw endpoint, its limits and the corpus gate are unchanged — see
> [AGENTS.md](../../AGENTS.md) and [docs/DEPLOY.md](../../docs/DEPLOY.md).

## 1. Goal & kernel journey

**Core promise.** Every draw in `/app/` comes from the whole reviewed corpus, not from 30
fixtures, and it survives attention: one small service answers `GET /api/v1/draw`, nginx keeps
floods away from it, and a bad corpus or a dead process fails calmly instead of taking the site
down.

**Kernel features (three).** *Corpus* — one generated file of reviewed pairs, loaded read-only
at boot, no database, no per-ghazal URL. *Draw* — the frozen wire contract
(`specs/001-client/PLAN.md` §4) served over the same origin, `exclude` honoured, uniform over
the published set. *Availability* — per-IP and global limits at nginx, a bounded in-flight
guard in the process, `429`/`503` in the contract's grammar, systemd supervision.

**Kernel journey** — one reader, one pass, 390×844 phone, production build:

- **KJ1** Opens `/app/`, taps, and the draw leaves the browser: one `GET /api/v1/draw`, the
  page shows a ghazal from the 168-pair pool (the fixtures it replaced had 30), no fixture JSON
  in the network log.
- **KJ2** «فال دوباره» twice: each is one request with `?exclude=<current>`, each returns a
  different number, no reload, no video.
- **KJ3** The service is stopped, then «فال دوباره» is tapped: the calm Persian message and
  «تلاش دوباره», no blank page; the site root and `/app/` still return 200; the service is
  started again and the retry draws.
- **KJ4** A committed corpus cannot lie: an unreviewed record makes `make server-corpus` fail
  and makes the service refuse to boot; nothing unpublished reaches a reader.
- **KJ5** `make deploy` publishes a wider reviewed batch — corpus, code, unit restart — and a
  new number appears in draws while `/app/_astro/*` hashes do not change.
- **KJ6** A flood of 25 draws in one second gets `429` with `Retry-After`; a normal draw two
  seconds later is `200`.

## 2. Scope

**In.** The ASGI service (two routes: `draw`, `health`), the corpus generator and its
publication gate, uniform draw with `exclude` and its 404 edge, nginx `limit_req`/`limit_conn`
zones with `429` + `Retry-After` and JSON error bodies, the in-process in-flight guard, the user
systemd unit and its install script, the deploy order (api → app → root) with a build-mode
guard and a health poll, the `make preview` API proxy, local and production verification
suites, and the document corrections this cycle makes false.

**Out.** The client UI and the draw payload (neither changes), per-ghazal routes or URLs,
caching/CDN, a database, accounts, auth, analytics, IP storage, sessions or cookies, weighted
or served-by-date draws, search, audio endpoints, docker, an admin surface, and any change to
the root page.

**Backlog** (named, not promised): audio served as static files, divan search endpoint, daily
فال, weighted draws, a corpus-wide read-time filter, a metrics endpoint.

## 3. Requirements

IDs are local to this cycle; a fix commit cites them as `[002-server/U4]`, not `[R5]`.

| ID | Requirement — acceptance example |
| --- | --- |
| R1 | **The frozen contract, served.** `GET /api/v1/draw` answers 200, `application/json`, `Cache-Control: no-store`, and a body that passes the client's own `assertDrawResponse` (schema 1, non-empty `couplets`, `faal.text`, ISO `faal.reviewed`, `source ∈ {recovered, authored}`). `GET /api/v1/health` answers 200 with `{status, schema, corpus, published}` and the same headers. The client contract suite runs against the real service and is green. |
| R2 | **`exclude` is honoured.** 60 consecutive draws with `?exclude=12` from a pool of 168 never return 12. A pool of one excluded record answers `404 {"error":{"code":"no_ghazal"}}`. A missing, non-integer or non-positive `exclude` is ignored, not an error. |
| R3 | **Only reviewed pairs publish.** The pool is `reviewed` ∩ has a ghazal, and `complete: false` records stay out. 500 draws return only numbers in the generated set. A corpus containing an unreviewed record fails both `make server-corpus` and the loader, and the loader's failure stops the process before it serves. |
| R4 | **The draw is uniform.** 20 000 draws over the 168-record pool reach every number and every share lands within ±25 % of `1/168` (seeded RNG seam, one test). |
| R5 | **The per-IP limit is real.** 25 rapid requests to `/api/v1/draw` from one address: the first 20 pass, at least one `429` follows with numeric `Retry-After ≥ 1` and body `{"error":{"code":"rate_limited",…}}`; one request 2 s later is `200`. Run by `make verify` against production, bounded at 26 requests. |
| R6 | **A global ceiling exists.** `nginx -T` on the host shows the two `limit_req_zone`s at http level (`$binary_remote_addr` at 60r/m and `$server_name` at 50r/s), the `limit_conn_zone`s (10 per IP, 100 global), and, in the `/api/v1/` location, `limit_req … burst=20 nodelay`, `limit_req … burst=100 nodelay`, `limit_conn` ×2 and `limit_req_status 429`. |
| R7 | **The process bounds its own concurrency.** With the in-flight cap set to 2 by env, three concurrent draws put the third on `503 {"error":{"code":"unavailable"}}` within the queue deadline; the first two are `200`. |
| R8 | **A dead upstream is not HTML.** With the service stopped, `/api/v1/draw` answers `503`, `application/json`, `no-store`, `{"error":{"code":"unavailable",…}}` — on the production vhost and on `make preview` — and the app shows its calm message; `GET /` and `GET /app/` still answer 200. |
| R9 | **Production ships the HTTP adapter.** The deployed `client/dist` contains a chunk with `/api/v1/draw`, and `make deploy` aborts before any sync when that string is absent. A live browser request list on `/app/` contains the same-origin draw and no fixture data. |
| R10 | **Local preview has the same door.** `make preview` proxies `/api/v1/*` to `127.0.0.1:8091` with the production headers; with the service down it answers the same `503` JSON as production, and the app reaches its calm state there first. |
| R11 | **Deploy order is fixed and abortive.** `make deploy` runs corpus check (`make server-corpus` then `--check`, aborting when the committed corpus is stale) → api → app → root, then a health poll (10 × 200 ms) and `make verify`. Any failed step stops the run; a failed api step never leaves a new app pointing at a dead service. No sudo is needed for the api path. |
| R12 | **Nothing is remembered.** The service reads no client address, sets no cookie, writes no file, keeps no draw history; two identical requests return independent draws; its journal line carries the corpus date, the published count and no query strings. |
| R13 | **The pool grows without an app rebuild.** After a review batch and `make server-corpus && make deploy`, new numbers appear in draws and `/app/_astro/*` file names are unchanged. |
| R14 | **The corpus file is generated.** `make server-corpus` is its only writer; `--check` fails on a stale or hand-edited file. The generator refactor leaves `client/src/fixtures/corpus.json` and `stress.json` byte-identical (`--check` green before and after). |

## 4. Active risk modules

**Deployment** (systemd unit + nginx proxy = a composed service).

Production composition: the one entry point is `uv run uvicorn server.app:app` against
`server/corpus.json`; every local gate (`make api-run`, the contract suite, `make preview`)
starts that same callable, differing only in env (`FAAL_API_CORPUS`, `FAAL_API_INFLIGHT`,
`FAAL_API_QUEUE_MS`) and port. No bespoke gate-only assembly.

Operator note (the daemon's whole surface):

```
systemctl --user {status,restart,stop} faal-api
journalctl --user -u faal-api -n 50          # one boot line: corpus date, published count
curl -s http://127.0.0.1:8091/api/v1/health  # {"status":"ok","schema":1,"corpus":"…","published":N}
make api-install                             # unit to ~/.config/systemd/user, linger once (sudo)
make api-run                                 # the same entry point in the foreground
```

Threat note (no Auth/user-data module: nothing personal is stored, the endpoint is read-only).
The hostile surface is a public GET with one integer parameter: `exclude` is validated and
ignored when malformed, the body is never echoed, the service binds `127.0.0.1` only, the
process never reads `X-Forwarded-For`, and no request is logged by the service. Rate limits
protect availability, **not** the corpus: a determined scraper can still walk the pool in
minutes. That is accepted (the texts are the tradition's; the review dates are what matter),
and it is recorded here so nobody expects the limiter to be a paywall.

## 5. Stack & dependencies

Python 3.12 (host) / 3.14 (dev), managed by **uv 0.13** with a committed `uv.lock` — the same
pattern `harzad-bot` already runs on this host.

- **uvicorn** (routine) — the only runtime dependency. A plain ASGI callable, no framework:
  `server/app.py` (routes, headers, in-flight guard), `server/corpus.py` (load, validate, draw).
  The corpus is loaded once at boot into a dict; no file is read per request.
- **unittest** (stdlib) — server tests; no pytest, no dev dependency tree.
- **Vitest/Playwright** (existing) — the client's contract suite runs against the real service.
- **nginx 1.24** — TLS, proxy, `limit_req`/`limit_conn`, JSON error bodies, `no-store`.
- **systemd user unit** — `faal-api.service`, `Restart=always`, `RestartSec=2`,
  `NoNewPrivileges=yes`, `PrivateTmp=yes`, `ProtectSystem=strict`, `ProtectHome=read-only`,
  `MemoryMax=256M`, `TasksMax=64`, listening on `127.0.0.1:8091`.

**Corpus.** `server/corpus.json` (~405 KB, committed) is written by `scripts/server_corpus.py`,
which shares one builder (`scripts/corpus_build.py`) with `scripts/app_fixtures.py` — one
validation, one record shape, one pairing rule (order *n* ↔ ghazal *n*, owner 2026-12-19). The
fixture files must come out byte-identical after the refactor.

**Wire.** The draw payload and its error grammar are defined once in
`specs/001-client/PLAN.md` §4 and **do not change**. This cycle adds two facts the client does
not see: `GET /api/v1/health` (operator only), and that a `429`/`503` may be produced by nginx
with the same JSON body shape, `Cache-Control: no-store` and `Retry-After: 2`. Unknown paths
under `/api/` answer `404` with `code: "unavailable"`; they are outside the contract.

## 6. Units

**U0 — Server scaffold.** Deps: none. `server/` tree, `pyproject.toml` + `uv.lock`, the
`corpus_build.py` refactor with unchanged fixture bytes, `scripts/server_corpus.py` + `--check`,
Make targets (`api-setup`, `api-run`, `api-test`, `server-corpus`, `server-corpus-check`,
`verify-server`), `deploy/systemd/faal-api.service`, `scripts/install-api.sh`. Criteria: R14;
`make server-corpus-check` green in both places; `make api-run` boots the callable.

**U1 — Walking skeleton (KJ1–KJ2).** Deps: U0. `GET /api/v1/draw` from the generated corpus
with `exclude`, `no-store`, JSON errors; `scripts/preview.py` proxies `/api/v1/*` and returns
the `503` shape when the upstream is down; an e2e (`client/test/api.spec.ts`) draws through the
real service and redraws with `exclude`. Criteria: R1, R2, R8, R10, R12.

**U2 — Publication gate.** Deps: U0. Loader validates schema, `reviewed` ISO, `source`,
non-empty `couplets`, pool ≥ 1, and exits non-zero on any violation; generator enforces the same
and excludes `complete: false`. Criteria: R3.

**U3 — Draw semantics.** Deps: U1. Uniform pick over pool minus `exclude`, `no_ghazal` on an
exhausted pool, malformed `exclude` ignored, injectable RNG. Criteria: R2, R4.

**U4 — Limits.** Deps: U1. nginx zones, `429` + `Retry-After` wording, `error_page 502/504` →
JSON `503` (with `proxy_intercept_errors` left off so the service's own 404/429/503 bodies pass
through untouched), `limit_except GET`, `expires off` + `no-store`, `limit_conn` status; the
service's in-flight cap and queue deadline. Criteria: R5, R6, R7, R8.

**U5 — Deploy and ops.** Deps: U1, U2. `make app-build` builds with `PUBLIC_CORPUS=http`
(`make app-build-fixtures` keeps the fixtures build the suites use), `deploy.sh` third sync
(api → app → root), build-mode
guard on `/api/v1/draw`, health poll, `/server/` excluded from the root sync, unit install with
linger, and `verify-live.py` gains health, draw shape, `no-store`, the bounded `429` trip and
its recovery. Criteria: R5, R8, R9, R11, R13.

**U6 — Docs and close.** Deps: U5. `AGENTS.md` (backend rules, deploy order, generated corpus,
no IP retention), `docs/DEPLOY.md` (api dir, unit, port, logs, rollback), `CONVENTIONS.md`
(server style, verify command), `docs/ROADMAP.md` (cycle line), and the ledger footer. Criteria:
`brana-gate claims` over every touched document.

## 7. Verification contract

```
make verify-server   # corpus --check, uv sync --frozen, server unittest, contract suite
                     # against the real service, preview + api e2e (skips loudly without uv)
make verify-app      # unchanged and must stay green; the client is untouched
make verify          # production: the existing checks, then /api/v1/health, /api/v1/draw
                     # (shape, no-store), one exclude draw, the 26-request 429 trip + recovery
```

`make verify-server` starts `uvicorn` on an ephemeral port with the committed corpus, waits for
`/api/v1/health`, exports `FAAL_API_ORIGIN`, runs `npm run test:contract` (the suite gains a
third origin — fixtures, mock, real) and `npx playwright test test/api.spec.ts`, then stops the
process. `make verify` is the only check that reads the deployed site and stays the last step of
`make deploy`; its `exclude` check is a smoke (one call), the exhaustive one is `test_corpus.py`.

Server tests are `unittest`: `test_corpus.py` (gate, pairing, uniformity, exclude, 404) and
`test_http.py` (routing, headers, error shapes, in-flight cap) driving the ASGI callable
directly — no socket, no dependency.

**Done** = `make verify-server` and `make verify-app` green, `make verify` green after a deploy,
and the owner has walked §8 on a phone against production.

## 8. Walkthrough script

Against `https://faal.navidam.ir/`, phone first, after `make deploy`:

1. Open `/app/`, tap, read. Draw until a number above 30 appears: the pool is 168, not the 30
   fixtures it replaced. (KJ1)
2. «فال دوباره» five times: every draw differs from the one on screen, no video replays, URL
   unchanged. (KJ2)
3. Devtools → Network: one same-origin `draw` per redraw, `no-store`, no fixture JSON.
4. Stop the service (`systemctl --user stop faal-api`) and redraw: calm message, «تلاش دوباره»,
   `/` and `/app/` still 200. Start it, retry, draw works. (KJ3, R8)
5. Open `/api/v1/draw` 25 times quickly in a tab: some `429` with `Retry-After`; a draw two
   seconds later is `200`. (R5)
6. Draw 20 times and confirm no unreviewed or obviously out-of-order number appears; errors
   never show a stack trace or English. (R3)
7. Deploy a wider batch: `make server-corpus && make deploy`; new numbers appear, one number
   that was absent before appears, `/app/_astro/*` names unchanged. (KJ5, R13)
8. `systemctl --user status faal-api`, `journalctl --user -u faal-api -n 20`: one boot line,
   corpus date, published count, no IPs, no query strings. (R12)
9. Root page `/` unchanged: no JS, no new requests, head checksum green in `make verify`.
10. Restart the host service once (`systemctl --user restart faal-api`) mid-visit and redraw:
    the app recovers without a reload beyond one automatic retry. (R7)
