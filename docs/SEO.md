# SEO plan — faal.navidam.ir

The app is the site, and it is **fully indexable**. The domain ranked as a فال حافظ
place-holder before launch, and the app inherits that aged, relevant domain. One URL, one
draw, no per-ghazal surface.

## Keyword map (Persian, primary intent)

| Intent | Query cluster | Where it lives now |
| --- | --- | --- |
| Brand / product | فال حافظ، فال حافظ آنلاین، faal hafez | `<title>`, `h1`, JSON-LD `name`/`alternateName` |
| Action | گرفتن فال حافظ، فال گرفتن با حافظ، قرعه دیوان حافظ | description, tagline, feature cards |
| Content | غزل حافظ، دیوان حافظ، شعر حافظ | eyebrow, verse block, feature card 2 |
| Meaning | تعبیر غزل حافظ، تعبیر فال حافظ، تفسیر فال | description, JSON-LD, ghazal/faal page |

The page deliberately targets **one** entity (فال حافظ) and a handful of related intents.
Do not add unrelated keywords; relevance is the whole point.

## On-page inventory

| Element | Value / rule |
| --- | --- |
| `<html lang>` | `fa-IR`, `dir="rtl"`, on both pages |
| `<title>` | `/`: `فال حافظ، فال آنلاین دیوان حافظ با تعبیر و صوت` · `/درباره/`: `فال حافظ چگونه گرفته می‌شود \| فال حافظ` |
| Description | ~155 chars, action + full ghazal + تعبیر غزل + audio + sources; the explainer's own says how a draw works |
| Canonical | `/` → `https://faal.navidam.ir/`; `/درباره/` → `https://faal.navidam.ir/درباره/` |
| hreflang | `fa-IR` + `x-default` → the page's own URL (single-language site) |
| robots meta | `index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1` on both |
| Verification | `google-site-verification` on `/` only — the property is verified from the root |
| OG / Twitter | title, description, alt text, 1200×630 PNG, `og:locale=fa_IR`, `og:image:secure_url` |
| Headings | exactly one `h1` per page; the doorway and the manuscript share the root's |
| Body copy | real text, no image-only copy, no lorem ipsum |
| Internal links | root → «درباره‌ی فال حافظ»; the explainer → «بازگشت به دیوان»; a draw is URL-less |
| External links | three profiles on the explainer (GitHub, Telegram, Instagram), `rel="me noopener"`, outbound only — zero third-party requests |
| Structured data | `/`: `WebSite` + `Organization` + `WebPage`; `/درباره/`: the same three plus `BreadcrumbList`, so no `@id` points off-page |
| Profiles | `Organization.sameAs` on both pages mirrors the explainer's «ارتباط» list |
| Sitemap | two URLs (`/` and `/درباره/`), `lastmod`, `changefreq`, `priority` |
| 404 | Astro page, Persian, `noindex, follow`, link home |

## Technical

- **Crawlable without JS.** The app's first screen (the closed book, the `h1`, the copy) is
  server-rendered; every word is in the HTML response.
- **Self-hosted woff2** — no render-blocking third-party origin, no CDN reachability risk
  for Iranian users.
- **Payload** ≈ 40 KB HTML+CSS and ≈ 130 KB of fonts (subset by `unicode-range`); only
  the weights actually used are declared.
- **HTML is `no-cache`**; fonts and icons are cached 30 days, media 7 days, and hashed
  build assets (`/_astro/*`) a year with `immutable` — a deploy changes their names.
  The template manifests stay `no-cache` so a new template appears without a rebuild.
- **gzip** on HTML/CSS/SVG/JSON; **HSTS**, **CSP**, `nosniff`, `frame-ancestors 'none'`.
- **No CLS on fonts**: `font-display: swap` + system fallbacks with similar metrics.
- **`theme-color`** ink `#07060b` so mobile browser chrome matches.

## Structured data (why this shape)

```jsonc
WebSite      → the entity: name, alternateName, url, inLanguage, publisher
Organization → the publisher node, with a square logo (used for knowledge panels)
WebPage      → this URL, description, primaryImageOfPage, isPartOf the site
```

Deliberately **not** used: `FAQPage` (no questions on the page), `SoftwareApplication`
(the app does not exist yet), `Review`/`AggregateRating` (nothing to rate). Fake markup is
a manual-action risk.

Validate after edits: <https://validator.schema.org/> and Google's Rich Results Test.

## Post-deploy steps (one-time, manual)

1. **Google Search Console** → property `https://faal.navidam.ir/`.
   - Done: **verified** (2026-12-16) through the HTML tag in the page's head, now in
     `client/src/pages/index.astro`, live at `https://faal.navidam.ir/`
     (`grep google-site-verification`). Keep the tag — removing it unverifies the property.
   - DNS TXT is the alternative if the tag ever has to go; it survives redeploys.
2. **Submit the sitemap:** `https://faal.navidam.ir/sitemap.xml`.
3. **URL Inspection → Request indexing** for `/` (speeds up first crawl).
4. **Bing Webmaster Tools** → "Import from GSC", then submit the same sitemap.
5. **Social preview check:** paste the URL into a card debugger; confirm `og.png` renders
   (the Persian text is rasterised, so it displays correctly everywhere).
6. Re-run `make verify` after any deploy.

Do not add `noindex` "temporarily": a page that is removed from the index takes weeks to
come back. If the site must go dark, serve a maintenance page with `503` instead.

## The app is the site

The app took the root on 2026-12-20. It is one door: a closed book, a draw, one whole ghazal
with its فال, a share card. `/` is the site's only indexed URL; `/app/` is a permanent
redirect to it.

| URL | What it is | Indexed? |
| --- | --- | --- |
| `/` | the app: one door, a dynamic URL-less draw | **yes** — `index, follow` |
| `/templates/…` | share-card templates, runtime files | no (assets) |
| `/api/v1/draw` | corpus endpoint | no (JSON, `no-store`) |
| `/app/…` | the old app URL | no — 301 to `/` |

Why there are no ghazal pages, though an earlier draft of the roadmap promised them:

- **The draw is an event, not an address.** A permalink turns a personal reading into a
  browseable divan, which is what the product deliberately is not.
- **A crawlable ghazal page needs a reviewed فال for that ghazal.** The reviewed set is
  still smaller than the corpus. Half-published pages are thin content, and the plan
  refuses them.
- **One door, one silence.** The root already ranks for the queries; a draw is where the
  فال happens, and it stays URL-less.

What that means:

- `sitemap.xml` carries two URLs — the door and «درباره‌ی فال حافظ». It never grows a ghazal
  entry, and the explainer describes the draw rather than indexing poems.
- `robots.txt` keeps `Allow: /` and the `Sitemap:` line; the app is indexable, so no rule
  is needed.
- The head — title, description, canonical, `og:url`, `og:image`, JSON-LD `@graph`,
  `meta robots: index, follow` — is in `client/src/pages/index.astro`. Do not add
  `noindex` to `/`.
- `make verify` checks the live page: `index, follow`, the canonical URL, one `h1`, valid
  JSON-LD, the CSP, the hashed assets and templates, a real 404, `/app/` 301, and the draw
  door. It fails loudly until the app and the service are deployed.

If ghazals are ever to be indexed, that is a new cycle with a data gate (every published فال
reviewed), real editorial text per page and a crawlable surface. Not a checkbox.

## Copy change checklist

- [ ] `<title>` and description still fit (~60 / ~155 chars) and match visible copy
- [ ] `og:title` / `og:description` still accurate; regenerate `og.png` if the promise changes
- [ ] JSON-LD `name`/`description` updated in the same commit
- [ ] `sitemap.xml` `<lastmod>` bumped
- [ ] `h1` unchanged unless the product name changes (then update brand mentions everywhere)
- [ ] No new keyword stuffing: one entity, honest claims
