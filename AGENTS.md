# AGENTS.md

Guidance for any agent (or human) editing this repo. Read this before touching files.

## What this repo is

A static site for فال حافظ at `https://faal.navidam.ir/`, in two areas:

- **The root page** (`index.html`, `assets/`) — the temporary coming-soon page. It exists to
  hold the domain, look finished, and start ranking in search before the app is ready.
- **The app** (`client/`) — Astro 5 + React islands, built to `client/dist/` and served at
  `/app/`. It is the product. The plan is [specs/001-client/PLAN.md](specs/001-client/PLAN.md).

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
  `make app-fixtures --check` and `make verify-app` must be green.
- `client/media-src/` holds supplied master assets: never deploy it, never delete it.
  `client/dist/` and `client/.astro/` are build output, not source.

## Deploy rules

- Deploy only with `make deploy` / `scripts/deploy.sh` (rsync to `nl`). No manual file
  copying, no editing files directly on the server. `--dry-run` prints what both syncs
  would change and writes nothing; `--no-verify` syncs without the live check.
- **The order is fixed, and it is the script's job:** `client/dist/` → `$DEST/app/` first
  (with `--delete`, so the previous build's hashed assets go), then the repo root →
  `$DEST/`. `set -euo pipefail` plus a guard on `client/dist/index.html` mean a failed app
  sync aborts before the root sync — the site is never left with a new root page and no
  app. Do not reorder the two by hand.
- The root sync excludes `/client/` (tests, fixtures, masters and a duplicate `dist` must
  never appear at the site root) and `/app/` (published by the first sync). That sync runs
  `--delete-excluded`, so `/app/` also carries a `protect` rule: the protect rule, not the
  exclusion, is what stops it from deleting the app it just published.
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
  `sitemap.xml`, `og.png`, then the app's perimeter — `/app/` 200 with
  `noindex, nofollow`, `/app` 301 to `/app/`, the CSS/JS and share templates under the
  app's CSP, and a missing `/app/_astro/…` as a real 404. It fails loudly, and it fails
  until the app is deployed.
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

For the app (`/app/`), the checks live in the repo:

```bash
make verify-app   # npm ci, astro check, build, fixtures --check, size, unit, contract, e2e, axe
make preview      # repo at / and client/dist at /app/ on :8080, gzip + the production CSP
make verify       # the deployed site: /app/ 200 noindex, /app 301, root head checksum
```

- `make verify` is the only check that reads the deployed site. It covers the app's
  perimeter (`/app/` 200 with `noindex, nofollow`, the 301, the app's CSS/JS and templates
  under the same CSP, a real 404 for a missing hashed asset) and proves the root `<head>`
  is byte-identical to `index.html`. It fails loudly until the app is deployed.

- `make preview` is the only honest local surface for the app: it serves the built files with
  the real `Content-Security-Policy`, so a CSP violation shows up here first.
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
