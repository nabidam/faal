# فال حافظ — coming-soon page

A single static, fully RTL Persian page that holds **https://faal.navidam.ir/** while the
real فال حافظ (Hafez divination) app is being built. It is designed to be indexable from
day one, so the domain starts collecting search presence before launch.

- **Live:** https://faal.navidam.ir/
- **Host:** `nl` → `/home/navid/projects/faal` (nginx 1.24, Ubuntu 24.04)
- **TLS:** certbot, `/etc/letsencrypt/live/faal.navidam.ir/`

## Design intent

One screen, no scrolling on desktop, three beats: the name, the promise, one Hafez verse.
Deep ink, warm gold, a hairline frame with manuscript-style corners. Type does the work:
**Lalezar** for the wordmark, **Vazirmatn** for everything else.

Nothing is interactive yet, and nothing needs JavaScript. The page is HTML + one CSS file
+ self-hosted fonts; the whole thing is smaller than a single photo.

## Stack and constraints

| Decision | Why |
| --- | --- |
| Plain HTML/CSS, no build step | The page is temporary; a toolchain would outlive its purpose. Edit and deploy. |
| Zero JavaScript | Nothing to hydrate, nothing to break, no console errors, best possible LCP. |
| Self-hosted fonts (woff2, `unicode-range` split) | No third-party requests, no CDN blocks, no font FOUT from another origin. |
| No analytics, no cookies, no forms | No consent banner, no spam surface, no backend. |
| Static files only | nginx serves bytes; the future app can replace `root` with `proxy_pass`. |

## Structure

```
index.html                 the page (content, meta, JSON-LD)
404.html                   Persian not-found page
robots.txt                 allow-all + sitemap pointer
sitemap.xml                single URL, hreflang fa-IR / x-default
site.webmanifest           PWA metadata (fa-IR, rtl, ink theme)
assets/css/main.css        tokens, layout, components, motion (single file)
assets/fonts/*.woff2       Vazirmatn 300/400/700 + Lalezar 400 (arabic + latin subsets)
assets/img/favicon.svg     source mark → rasterised to PNG icons
assets/img/og.svg          source card → rasterised to og.png (1200×630)
assets/img/og.png          social preview image
assets/img/icon-*.png      PWA icons
data/hafez.json            pinned Hafez corpus (692 poems) — rebuilt by `make data`
data/faal-draft.json       439 فال drafts, cut by page geometry and bound to their ghazal
data/faal.json             the publishable set — drafts + the reviewed hand edits
data/review-*.md           review sheets for the owner (ghazal + fal side by side)
scripts/build-data.py      ganjoor-data snapshot → data/hafez.json
scripts/faal-repair.py     OCR text of the scanned appendix → draft فال texts
scripts/faal-pages.py      splits the scan leaf by leaf (`make fal-pages`)
scripts/faal-edit.py       draft → faal.json; holds every hand edit and its `note`
scripts/faal-review.py     writes a review sheet for any range of entries
scripts/faal-status.py     prints coverage and the known damage (`make fal-status`)
scripts/faal-sources.py    compares every fal corpus we hold (`make fal-sources`)
scripts/import-meykade.py  Meikade offline pack -> data/import/ (`make fal-import`)
scripts/import-apks.py     APK survey, one adapter per app (`make fal-apks`)
scripts/faaltext.py        normalise / letters helpers shared by the importers
scripts/faal-align.py      asks a model which ghazal each draft belongs to
deploy/nginx/*.conf        production vhost (TLS, headers, caching, CSP)
scripts/deploy.sh          rsync public files to nl + HTTPS verification
scripts/install-nginx.sh   install/update the vhost on nl (sudo on remote)
Makefile                   make serve / deploy / nginx / verify
docs/DATA.md               where the poem text, the فال texts and the audio come from
docs/IMPORT.md             extracting fal texts from Android apps (extraction record)
docs/DECISION.md           which corpus we publish, and why — read this first
docs/ROADMAP.md            phases from this page to the real app
docs/DEPLOY.md             host facts, certbot, troubleshooting
docs/SEO.md                checklist and keyword map
docs/DESIGN.md             tokens and design intent
```

## Local preview

```bash
make serve            # http://localhost:8080
```

Any static server works; paths in the HTML are root-absolute (`/assets/...`), so open the
site from a server root, not with `file://`.

## Deploy

```bash
make deploy           # rsync + verify page, robots, sitemap, og image over HTTPS
```

The script copies **only public files** (HTML, assets, robots, sitemap, manifest) and keeps
`docs/`, `scripts/`, `deploy/` and git metadata on the machine. It also ensures `www-data`
can traverse `/home/navid` (`chmod o+x`), which nginx needs to reach the project folder.

First-time / vhost changes:

```bash
make nginx            # copies deploy/nginx/faal.navidam.ir.conf to nl and reloads nginx
```

Details, rollback and renewal notes: [docs/DEPLOY.md](docs/DEPLOY.md).

## SEO — what is already in place

- Absolute canonical, `hreflang` (`fa-IR`, `x-default`), `og:url`, `og:image` (1200×630).
- Persian `<title>` (61 chars) + description (~150 chars) aimed at «فال حافظ» /
  «فال حافظ آنلاین» / «فال Hafez».
- `robots` = `index, follow, max-image-preview:large`; `robots.txt` allows all major
  crawlers *and* AI crawlers explicitly, and points to the sitemap.
- JSON-LD `@graph`: `WebSite` + `Organization` + `WebPage` (fa-IR, publisher, primary image).
- Readable, crawlable text (h1 → h2 → h3), a real Hafez couplet, no text in images.
- `sitemap.xml` with `lastmod`, `changefreq=weekly`, `priority=1.0`.
- Fast by construction: no JS, no external requests, ~206 KB total over the wire,
  long-cacheable assets, HTML always revalidated, gzip, HSTS + CSP + `nosniff` from nginx.
- Measured (Lighthouse 12, mobile throttling, production): **SEO 100, Accessibility 100,
  Best Practices 100, Performance 93–94**; LCP ≈ 1.5–1.7 s, CLS 0. axe-core: 0 violations.

### After the first deploy (you, once)

1. **Google Search Console** → property `https://faal.navidam.ir/` — **verified** via the
   HTML tag in `index.html` (keep that meta; removing it unverifies).
2. Submit `https://faal.navidam.ir/sitemap.xml`, request indexing for `/`.
3. **Bing Webmaster Tools** → import from GSC, submit the same sitemap.
4. Check the card in a preview debugger (`og:image` is live at
   `https://faal.navidam.ir/assets/img/og.png`).
5. Optional: add the domain to Yandex/Naver if you care about those markets.

Full checklist and keyword map: [docs/SEO.md](docs/SEO.md).

## Building the app on this domain

The corpus and content plan is researched and written down, not guessed:

- [docs/DATA.md](docs/DATA.md) — Ganjoor as the text source (495 غزل, with metre, radif
  and مصراع-level verses), the six فال corpora found in the wild and why none of them is
  the historical text, the scanned «تعبیر غزل» appendix as the register to write in.
- [docs/ROADMAP.md](docs/ROADMAP.md) — text snapshot → 495 فال texts → MVP → **audio
  (an MP3 recitation per ghazal is a launch requirement)** → release.

Keep this page live until the app replaces it at the same URLs.

## Replacing this page with the real app

Keep everything under *TLS / headers / caching* in the vhost; change only the content
handler. Two clean paths:

- **SPA/static build:** build into `/home/navid/projects/faal` (or `…/dist`) and point
  `root` there, keeping `try_files … /index.html` for client routes.
- **Server app:** replace `location / { try_files … }` with `proxy_pass http://127.0.0.1:PORT`
  and keep the ACME block, certificate paths and security headers.

When the app ships, update `index.html` meta/JSON-LD, `sitemap.xml` (`lastmod`, real URLs),
and re-run the SEO checklist. Do not drop the coming-soon page until the app is live.

## Credits

- Type: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) and
  [Lalezar](https://fonts.google.com/specimen/Lalezar) — both SIL OFL 1.1, see
  [LICENSES.md](LICENSES.md).
- Verse: Hafez, *Divan*, public domain.
