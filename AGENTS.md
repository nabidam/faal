# AGENTS.md

Guidance for any agent (or human) editing this repo. Read this before touching files.

## What this repo is

A **temporary, static, single-page** coming-soon site for فال حافظ at
`https://faal.navidam.ir/`. It exists to hold the domain, look finished, and start ranking
in search before the real app launches. It is not the app.

Hard constraints — do not break them without asking the owner:

- **No build step, no framework, no bundler, no package.json.** Plain HTML + CSS.
- **No JavaScript.** Zero. If a feature seems to need JS, it does not belong on this page.
- **No third-party requests** (no CDNs, no Google Fonts links, no analytics, no tracking).
- **Persian only, `lang="fa-IR"`, `dir="rtl"`.** Latin is only for the domain text.
- **No forms, no cookies, no backend.** Nothing that collects data.
- Static hosting: nginx serves files from `/home/navid/projects/faal` on host `nl`.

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

## Deploy rules

- Deploy only with `make deploy` / `scripts/deploy.sh` (rsync to `nl`). No manual file
  copying, no editing files directly on the server.
- `deploy.sh` rsyncs the repo root, so anything not excluded becomes public at the site root.
  `data/`, `.env*`, `docs/`, `scripts/` and `deploy/` are excluded — keep it that way, and
  check any new directory against this rule before adding it.
- Vhost changes: edit `deploy/nginx/faal.navidam.ir.conf`, then `make nginx`
  (`nginx -t` runs before reload). Never restart nginx blindly.
- **Never commit secrets.** The sudo password, tokens and Search Console values (once
  pasted) stay out of git. Do not print them into files, docs or shell history.
- Verify after deploy: `make verify` and a real browser check of the page.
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

## Commits

Conventional style, imperative, scoped when useful:

```
feat: add Persian coming-soon page
fix: keep frame inside the document on long mobile pages
docs: document GSC verification steps
chore: refresh og image
```
