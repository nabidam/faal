# فال حافظ

The site for **https://faal.navidam.ir/**: one door, one نیّت, one whole ghazal with its
فال. Persian, RTL, quiet, and nothing remembered afterwards.

- **Live:** https://faal.navidam.ir/
- **Host:** static files from `client/dist` behind nginx, one systemd user unit for the draw.
  The host's name, address and absolute paths are deliberately not recorded in this repo.
- **TLS:** certbot, standard Let's Encrypt paths (see [docs/DEPLOY.md](docs/DEPLOY.md)).

The coming-soon page is retired: `client/dist` is the whole site and the domain root. The
old `/app/` URL answers 301 to `/`.

## Stack and constraints

| Decision | Why |
| --- | --- |
| Astro 5 static output + React 19 islands, TypeScript, plain CSS | One page and one interactive surface without shipping a framework runtime twice. |
| Self-hosted fonts (woff2, `unicode-range` split) | No third-party requests, no CDN blocks. |
| No analytics, no cookies, no accounts, no history | A draw is an event, not a record; the نیّت never leaves the browser. |
| One ASGI callable for the draw | The app is static; only `/api/v1/` is dynamic. |
| Strict CSP, `script-src 'self'; style-src 'self'` | No inline script or style, on the page or on any asset. |
| No per-ghazal routes | The draw is dynamic and URL-less; there is no divan to browse. |

## Design

Night ink + warm gold, a manuscript frame, typography first. Tokens live in
`client/src/styles/tokens.css`; the intent is in [client/DESIGN.md](client/DESIGN.md). The
retired coming-soon page keeps its record in [docs/DESIGN.md](docs/DESIGN.md).

## Structure

```
client/                    the site — Astro app, built to client/dist/
client/src/pages/           index.astro (the door) + درباره.astro (the explainer) + 404.astro
client/src/islands/         doorway and share-sheet React islands
client/src/corpus/          fixture vs HTTP adapter seam
client/public/             everything served verbatim: fonts, icons, og card,
                            robots.txt, sitemap.xml, site.webmanifest, templates/
client/media-src/          supplied masters; never deployed
server/                    the draw service (ASGI callable + generated corpus)
server/corpus.json         generated; `make server-corpus` is its only writer
data/hafez.json            pinned Hafez corpus (692 poems) — rebuilt by `make data`
data/faal.json             the publishable فال set — drafts + reviewed hand edits
data/review-*.md           review sheets for the owner (ghazal + فال side by side)
scripts/build-data.py      ganjoor-data snapshot → data/hafez.json
scripts/faal-edit.py       draft → faal.json; holds every hand edit and its note
scripts/app_fixtures.py    data/ → client fixture records + stress fixture
scripts/server_corpus.py   data/ → server/corpus.json (reviewed pairs only)
scripts/deploy.sh          corpus check, api sync, site sync, health poll, verify
deploy/nginx/*.conf        production vhost (TLS, headers, caching, CSP, limits)
Makefile                   make app-build / deploy / nginx / verify / preview
docs/DEPLOY.md             host facts, rollback, certbot, troubleshooting
docs/SEO.md                checklist and keyword map
docs/DATA.md               where the text comes from and what must not be copied
```

## Local preview

```bash
make app-setup        # npm ci in client/
make app-build        # PUBLIC_CORPUS=http build into client/dist
make preview          # http://localhost:8080/ with the production CSP, API proxied
```

Any static server works for the built files, but `make preview` is the honest surface: it
serves `client/dist` at `/` with the real `Content-Security-Policy` and proxies
`/api/v1/*` to the service.

## Deploy

```bash
make server-corpus    # after a review batch
make app-build        # client/dist must be the PUBLIC_CORPUS=http build
make deploy           # corpus check, api sync + restart, site sync, verify
```

The script copies `client/dist/` to the site root and `server/` + `pyproject.toml` +
`uv.lock` to the host, then runs the health poll and `make verify`. It never hand-copies a
file and never publishes a fixtures build. Details and rollback: [docs/DEPLOY.md](docs/DEPLOY.md).

## SEO

- Absolute canonical, `hreflang` (`fa-IR`, `x-default`), `og:url`, `og:image` (1200×630).
- `<title>` + description aimed at «فال حافظ» / «فال حافظ آنلاین».
- `robots` = `index, follow, max-image-preview:large`; `robots.txt` allows crawlers and
  points to the sitemap; `sitemap.xml` has two URLs: the door and «درباره‌ی فال حافظ».
- JSON-LD `@graph`: `WebSite` + `Organization` + `WebPage` (fa-IR, publisher, primary image).
- One `h1` in any state, real crawlable text, no text in images.
- HTML revalidated; hashed assets `immutable`; gzip, HSTS + CSP + `nosniff` from nginx.

Checklist and keyword map: [docs/SEO.md](docs/SEO.md).

## Corpus and audio

- [docs/DATA.md](docs/DATA.md) — Ganjoor as the text source (495 غزل, with metre, radif
  and مصراع-level verses), the scanned «تعبیر غزل» appendix as the register, and the
  rewrites that must never be copied.
- [docs/ROADMAP.md](docs/ROADMAP.md) — text snapshot → فال texts → MVP → audio (a recitation
  per ghazal is a launch requirement) → release.

Audio ships only with rights in writing, self-hosted; no recording is in the repo today.

## Credits

- Type: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) and
  [Lalezar](https://fonts.google.com/specimen/Lalezar) — both SIL OFL 1.1, see
  [LICENSES.md](LICENSES.md).
- Verse: Hafez, *Divan*, public domain.
