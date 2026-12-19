# AGENTS.md

Guidance for any agent (or human) editing this repo. Read this before touching files.

## What this repo is

A site for فال حافظ at `https://faal.navidam.ir/`, in three areas:

- **The root page** (`index.html`, `assets/`) — the temporary coming-soon page. It exists to
  hold the domain, look finished, and start ranking in search before the app is ready.
- **The app** (`client/`) — Astro 5 + React islands, built to `client/dist/` and served at
  `/app/`. It is the product. The plan is [specs/001-client/PLAN.md](specs/001-client/PLAN.md).
- **The service** (`server/`) — one plain ASGI callable behind `/api/v1/`, serving the draw
  from the generated corpus. The plan is [specs/002-server/PLAN.md](specs/002-server/PLAN.md).

The rules are split accordingly. **Root page** — do not break these without asking the owner:

- **No build step, no framework, no bundler, no package.json for the root page.** Plain HTML
  + CSS, served as files.
- **No JavaScript on the root page.** Zero. If a feature seems to need JS there, it does not
  belong on that page. (JavaScript lives in `client/`, and only there.)
- **No third-party requests** (no CDNs, no Google Fonts links, no analytics, no tracking).
- **Persian only, `lang="fa-IR"`, `dir="rtl"`.** Latin is only for the domain text.
- **No forms, no cookies, no backend.** Nothing that collects data.
- Static hosting: nginx serves files from `/home/navid/projects/faal` on host `nl`
  (the built app is a subdirectory of that root, `/app/`).

## Copy rules

- Tone: calm, literary, respectful. Short sentences. No marketing hype, no exclamation
  marks, no emoji.
- Use Persian typography correctly: `ی`/`ک` Persian forms, `نیم‌فاصله` (ZWNJ) where the
  language needs it (`به‌زودی`, `می‌شود`), Persian digits for Persian numbers (`۱۴۰۵`).
- Do not promise features that are not planned; the three feature cards describe what the
  app will do (نیت، غزل، تعبیر).
- The verse is Hafez and public domain. Keep the attribution line.
- No contact/social links yet — the owner explicitly asked to skip them.

## Design rules

- Concept: night ink + warm gold, a manuscript frame, typography-first. See
  [docs/DESIGN.md](docs/DESIGN.md) for tokens.
- Use the existing CSS custom properties in `assets/css/main.css`; do not hardcode new
  hex values in components.
- Gold text on ink only; body copy uses `--text` / `--text-soft` / `--text-muted`.
- Icons are inline SVG, 1.5px stroke, `currentColor`. Never emoji as icons.
- Motion: transform/opacity only, 150–300ms for UI, entrance ≤760ms, and everything must
  be disabled under `prefers-reduced-motion: reduce`.
- Keep the layout to one viewport on desktop (≥1024px) and no horizontal scroll at 320px.

## Generated assets (do not hand-edit the PNGs)

| Output | Source | Command |
| --- | --- | --- |
| `assets/img/og.png` | `assets/img/og.svg` | `rsvg-convert -w 1200 -h 630 og.svg -o og.png` |
| `assets/img/icon-192.png` | `assets/img/favicon.svg` | `rsvg-convert -w 192 -h 192 favicon.svg -o icon-192.png` |
| `assets/img/icon-512.png` | `assets/img/favicon.svg` | `rsvg-convert -w 512 -h 512 …` |
| `assets/img/apple-touch-icon.png` | `assets/img/favicon.svg` | `rsvg-convert -w 180 -h 180 …` |

Persian text inside SVG is shaped by pango; the host needs **Vazirmatn** and **Lalezar**
installed in `~/.local/share/fonts` for correct rendering. If the OG card renders with
tofu or disconnected letters, install the fonts and re-run the command.

## SEO invariants

Every change must keep these true:

1. Exactly **one `<h1>`**; headings are sequential.
2. `<title>`, `meta description`, `canonical`, `og:url` and `og:image` are absolute and
   point at `https://faal.navidam.ir/`.
3. JSON-LD `@graph` stays valid JSON (no trailing commas) and `inLanguage` stays `fa-IR`.
4. `robots.txt` keeps `Allow: /` and the `Sitemap:` line.
5. When visible copy changes, bump `<lastmod>` in `sitemap.xml`.
6. No image-only text: everything meaningful is real, crawlable HTML text.
7. `meta robots` stays `index, follow` — this page is meant to rank.

Checklist after edits: [docs/SEO.md](docs/SEO.md).

## Data and content (app phase)

The coming-soon constraints above stay in force until a release explicitly replaces them.
For the app's data, these are not negotiable:

- Poem text comes from a **pinned Ganjoor snapshot** and a rebuild script; never hand-edit
  the generated data file, and never fetch `@main` at runtime.
- Every فال text carries a `source` (`recovered` or `authored`) and a `reviewed` date.
  Unreviewed text does not publish.
- **Never copy** فال text from `taktemp`, `kavehbc/hafez`, `alamto`, `fardayetaze` or
  `hafez.it`. They are rewrites of the same historical appendix; get it from the source.
- Audio only with rights in writing, self-hosted; **never hotlink** another site's MP3, and
  keep master recordings out of git.
- No user data: a نیّت is typed and used in the browser, never sent or stored.

Details and the source survey: [docs/DATA.md](docs/DATA.md). Order of work:
[docs/ROADMAP.md](docs/ROADMAP.md).

## The app (`client/`)

`client/` is the only place JavaScript lives: Astro 5 static output, React 19 islands,
TypeScript 5, plain CSS. Read [CONVENTIONS.md](CONVENTIONS.md) and
[client/DESIGN.md](client/DESIGN.md) before editing it.

- **The production CSP is `script-src 'self'; style-src 'self'`, with no `unsafe-inline`.**
  So: no inline `<style>`, no markup-level `style` attribute, no eval, and
  `inlineStylesheets: 'never'` stays on. Dynamic styling goes through CSSOM or a class. A
  `securitypolicyviolation` event is a failing test, not a warning.
- **The corpus is never bundled.** The client ships a handful of fixture records
  (`client/src/fixtures/corpus.json`, generated by `make app-fixtures`), never the divan.
  A draw is dynamic and URL-less; there are no per-ghazal routes.
- **The app stays out of search.** `/app/` carries `noindex, nofollow`; robots.txt and
  `sitemap.xml` never mention an app or ghazal URL.
- **Tokens are the only colours.** Use the custom properties in
  `client/src/styles/tokens.css`; a new hex value in a component is a defect. No CSS framework.
- **Fonts come from the root page's `/assets/fonts`** — never a duplicate copy, never a CDN.
  Persian only, `lang="fa-IR"`, `dir="rtl"`; Persian digits in the UI, never in the data.
- **Never hand-edit generated fixtures.** `make app-fixtures` is the only writer;
  `make app-fixtures-check` and `make verify-app` must be green.
- `client/media-src/` holds supplied master assets: never deploy it, never delete it.
  `client/dist/` and `client/.astro/` are build output, not source.

## The service (`server/`)

One plain ASGI callable, uvicorn only, no framework; Python 3.12 on the host, managed by `uv`
from the committed `uv.lock`. Read [CONVENTIONS.md](CONVENTIONS.md) and
[docs/DEPLOY.md](docs/DEPLOY.md) before editing it.

- `server/app.py` is the callable (the two routes, the headers, the in-flight guard);
  `server/corpus.py` loads, validates and draws. Tests are stdlib `unittest` in
  `server/test/`. The draw payload and its error grammar stay frozen in
  [specs/001-client/PLAN.md](specs/001-client/PLAN.md) §4; `/api/v1/health` is operator-only.
- **`server/corpus.json` is generated.** `make server-corpus` is its only writer; never
  hand-edit it. `make server-corpus-check` fails on a stale or hand-edited file, and
  `scripts/corpus_build.py` is the one builder it shares with `client/src/fixtures/corpus.json`.
- **Only reviewed pairs publish.** The pool is reviewed ∩ has a ghazal, and
  `complete: false` records stay out. The loader refuses the whole file — schema, ISO snapshot
  date, non-empty pool, positive `ghazal.number`, non-empty `couplets`, real `faal.text`, a
  known `source`, an ISO `reviewed` — and the process stops before it serves. The generator
  enforces the same rules; neither is a place to patch a record by hand.
- **Nothing is remembered.** The service reads no client address, sets no cookie, writes no
  file, keeps no draw history, and its journal carries no query strings or client addresses.
  `--no-access-log` stays; nginx sends no `X-Forwarded-For`. The corpus date and published
  count are on `/api/v1/health`.
- The unit is `deploy/systemd/faal-api.service`, binding `127.0.0.1:8091` only; nginx is the
  public door, with the `limit_req`/`limit_conn` zones and the JSON `429`/`503` bodies. Install
  the unit once with `make api-install` (sudo only for linger). `make api-run` runs the same
  entry point in the foreground. `make verify-server` is the local gate.

## Deploy rules

- Deploy only with `make deploy` / `scripts/deploy.sh` (rsync to `nl`). No manual file
  copying, no editing files directly on the server. `--dry-run` prints the guards and all
  three syncs and writes nothing; `--no-verify` syncs without the live check.
- **The order is fixed, and it is the script's job:** corpus check (`make server-corpus-check`,
  aborting when the committed corpus is stale) → build-mode guard (`/api/v1/draw` must be in
  `client/dist`) → api sync (`server/`, `pyproject.toml`, `uv.lock`) → `uv sync --frozen` →
  `systemctl --user restart faal-api` (after proving the candidate imports) → health poll
  (10 × 200 ms on loopback, then the public door) → `client/dist/` → `$DEST/app/` → the repo
  root → `$DEST/` → `make verify`. `set -euo pipefail`; a failed api step, venv sync, import
  proof, restart or health poll aborts before the app sync, so a new app is never published
  over a service that did not come back. A failed loopback poll restores the previous
  `server/` tree from `$DEST-prev` and restarts it. Do not reorder the steps by hand.
- The deploy refuses a fixtures build — run `make app-build` (`PUBLIC_CORPUS=http`) first;
  `make app-build-fixtures` is the suites' build and must not be deployed. The api step needs
  no sudo, but it does need the unit installed once with `make api-install`; without it the
  deploy stops with that one command.
- The app sync runs `--delete`, so the previous build's hashed assets go. The root sync
  excludes `/client/` (tests, fixtures, masters and a duplicate `dist` must never appear at
  the site root) and `/app/`, `/server/`, `/.venv/`, `pyproject.toml`, `uv.lock` (all
  published or built by an earlier step). That sync runs `--delete-excluded`, so each of
  those also carries a `protect` rule: the protect rule, not the exclusion, is what stops it
  from deleting the tree the earlier steps just published. The vhost denies `/server/`,
  `/.venv/`, `/pyproject.toml` and `/uv.lock` — they are at the web root but never public —
  and `/api/v1/` logs the status only (no address, no request line) with its own
  `error_log … crit` (a passed limit otherwise logs the request line and address).
- Anything not excluded becomes public at the site root. `data/`, `docs/`, `specs/`,
  `scripts/`, `review/`, `deploy/`, `.git/`, `.githooks/`, `.brana/`, `*.md` and `.env*` are excluded
  — keep it that way, and check any new directory against this rule before adding it.
- Vhost changes: edit `deploy/nginx/faal.navidam.ir.conf` (and
  `deploy/nginx/snippets/faal.navidam.ir.headers.conf` for the header set), then
  `make nginx` — it installs both files and runs `nginx -t` before the reload. Never
  restart nginx blindly. A location-level `add_header` cancels the server-level headers,
  so a location that adds one includes the snippet again.
- **Never commit secrets.** The sudo password, tokens and Search Console values (once
  pasted) stay out of git. Do not print them into files, docs or shell history.
- Verify after deploy: `make verify` and a real browser check of the page. `make verify`
  is production-facing: the root page and its `<head>` checksum, `robots.txt`,
  `sitemap.xml`, `og.png`, the app's perimeter — `/app/` 200 with
  `noindex, nofollow`, `/app` 301 to `/app/`, the CSS/JS and share templates under the
  app's CSP, and a missing `/app/_astro/…` as a real 404 — then the draw door:
  `/api/v1/health`, one draw (shape, `no-store`), one `exclude` draw, and the bounded
  26-request `429` trip plus its recovery. It fails loudly.
- The site must never be left in a half-deployed state; `rsync` runs atomically enough for
  static files, but always confirm the HTTPS status code afterwards.

## Testing before you call it done

```bash
make serve
```

- 1440×900, 1024×768, 768×1024, 390×844, 360×740 → no horizontal scroll, no clipped text.
- 200% browser zoom → still readable.
- `prefers-reduced-motion: reduce` → all content visible, no drifting glow surprises.
- Keyboard: `Tab` reaches the skip link and shows a visible focus ring.
- Contrast: body ≥ 4.5:1, large display text ≥ 3:1.
- Console: no errors, no failed requests, no third-party hosts in the network panel.
- `python3 -m http.server` + axe-core (or Lighthouse) → 0 violations, SEO ≥ 95.

For the app and the service, the checks live in the repo:

```bash
make verify-app    # npm ci, astro check, build, fixtures --check, size, unit, contract, e2e, axe
make verify-server # corpus --check, uv sync --frozen, server unittest, contract + api e2e
make preview       # repo at / and client/dist at /app/ on :8080, gzip + the production CSP
make verify        # the deployed site: root head, SEO files, /app/, the draw door
```

- `make verify` is the only check that reads the deployed site. It covers the app's
  perimeter (`/app/` 200 with `noindex, nofollow`, the 301, the app's CSS/JS and templates
  under the same CSP, a real 404 for a missing hashed asset), proves the root `<head>`
  is byte-identical to `index.html`, and checks the draw door (`/api/v1/health`, one draw
  shape with `no-store`, one `exclude` draw, the bounded 26-request `429` trip and the
  recovery). It fails loudly until the app and the service are deployed.

- `make verify-server` is the service's local gate: the corpus is current, the venv is
  frozen, the unittest suite runs, then one real uvicorn on an ephemeral port runs the
  client's contract suite and `test/api.spec.ts` against it. Nothing skips.
- `make preview` is the only honest local surface for the app: it serves the built files with
  the real `Content-Security-Policy`, so a CSP violation shows up here first, and proxies
  `/api/v1/*` to the service so a draw is exercised under the same headers.
- Manual pass at 320, 390, 768, 1440 and 844×390: no horizontal scroll, the field scrolls, the
  poem never climbs onto the ornament, keyboard reaches the field and both controls.
- The app is `noindex, nofollow` today; nothing about it is submitted to Search Console.

## Commits

Conventional style, imperative, scoped when useful:

```
feat: add Persian coming-soon page
fix: keep frame inside the document on long mobile pages
docs: document GSC verification steps
chore: refresh og image
```
