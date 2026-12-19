# SEO plan — faal.navidam.ir

The page is a place-holder, but it is a **fully indexable** one. The goal is that
`faal.navidam.ir` is already understood by search engines as a فال حافظ site on launch day,
so the real app inherits an aged, relevant domain instead of starting from zero.

## Keyword map (Persian, primary intent)

| Intent | Query cluster | Where it lives now |
| --- | --- | --- |
| Brand / product | فال حافظ، فال حافظ آنلاین، faal hafez | `<title>`, `h1`, JSON-LD `name`/`alternateName` |
| Action | گرفتن فال حافظ، فال گرفتن با حافظ، قرعه دیوان حافظ | description, tagline, feature cards |
| Content | غزل حافظ، دیوان حافظ، شعر حافظ | eyebrow, verse block, feature card 2 |
| Meaning | تعبیر فال حافظ، تفسیر فال | feature card 3, description |

The page deliberately targets **one** entity (فال حافظ) and a handful of related intents.
Do not add unrelated keywords; relevance is the whole point.

## On-page inventory

| Element | Value / rule |
| --- | --- |
| `<html lang>` | `fa-IR`, `dir="rtl"` |
| `<title>` | `فال حافظ | فال آنلاین دیوان حافظ — به‌زودی` (~59 chars) |
| Description | ~150 chars, includes the action and the launch state |
| Canonical | `https://faal.navidam.ir/` (absolute, no trailing variants) |
| hreflang | `fa-IR` + `x-default` → same URL (single-language site) |
| robots meta | `index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1` |
| OG / Twitter | title, description, 1200×630 PNG, `og:locale=fa_IR` |
| Headings | one `h1` (فال حافظ), one `h2` (visually hidden section label), three `h3` |
| Body copy | real text, no image-only copy, no lorem ipsum |
| Internal links | none yet (single page) — skip link only, which is fine |
| External links | none (zero third-party requests) |
| Structured data | `WebSite` + `Organization` + `WebPage`, all `fa-IR` |
| Sitemap | one URL, `lastmod`, `changefreq weekly`, `priority 1.0` |
| 404 | Persian, `noindex, follow`, link home |

## Technical

- **Crawlable without JS.** The page has no scripts; every word is in the HTML response.
- **Self-hosted woff2** — no render-blocking third-party origin, no CDN reachability risk
  for Iranian users.
- **Payload** ≈ 40 KB HTML+CSS and ≈ 130 KB of fonts (subset by `unicode-range`); only
  the weights actually used are declared.
- **HTML is `no-cache`**; root assets are cached 7–30 days, and the app's hashed build
  assets (`/app/_astro/*`) a year with `immutable` — a deploy changes their names.
  The app's template manifests stay `no-cache` so a new template appears without a rebuild.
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
   - Done: **verified** (2026-12-16) through the HTML tag in `index.html`, live at
     `https://faal.navidam.ir/` (`grep google-site-verification`). Keep the tag — removing it
     unverifies the property.
   - DNS TXT is the alternative if the tag ever has to go; it survives redeploys.
2. **Submit the sitemap:** `https://faal.navidam.ir/sitemap.xml`.
3. **URL Inspection → Request indexing** for `/` (speeds up first crawl).
4. **Bing Webmaster Tools** → "Import from GSC", then submit the same sitemap.
5. **Social preview check:** paste the URL into a card debugger; confirm `og.png` renders
   (the Persian text is rasterised, so it displays correctly everywhere).
6. Re-run `make verify` after any deploy.

Do not add `noindex` "temporarily": a page that is removed from the index takes weeks to
come back. If the site must go dark, serve a maintenance page with `503` instead.

## When the real app ships

The app ships at `/app/`, and it does **not** ship a crawlable surface. It is one door: a
closed book, a draw, one whole ghazal with its فال, a share card. `/` stays the site's only
indexed URL. The decision is recorded in [ROADMAP.md](ROADMAP.md) (phase 3) so it is not
reopened by accident.

| URL | What it is | Indexed? |
| --- | --- | --- |
| `/` | coming-soon page — the site's only indexed URL | yes |
| `/app/` | the app: dynamic, URL-less draw | **no** — `noindex, nofollow` |
| `/app/templates/…` | share-card templates, runtime files | no (assets) |
| `/api/v1/draw` | corpus endpoint | no (JSON, `no-store`) |

Why there are no ghazal pages, though an earlier draft of the roadmap promised them:

- **The draw is an event, not an address.** A permalink turns a personal reading into a
  browseable divan, which is what the product deliberately is not.
- **A crawlable ghazal page needs a reviewed فال for that ghazal.** The reviewed set is a
  pilot of thirty. Half-published pages are thin content, and the plan refuses them.
- **One door, one silence.** The root page already ranks for the queries; the app is where the
  فال happens, and it stays out of the index until the corpus is reviewed end to end.

What that means on launch day:

- `sitemap.xml` keeps its single URL. It never grows a `/app/` or ghazal entry.
- `robots.txt` keeps `Allow: /` and the `Sitemap:` line; it does not need an app rule because
  the app's own head carries `noindex, nofollow`.
- The root `<head>` — title, description, canonical, `og:url`, `og:image`, JSON-LD `@graph`,
  `meta robots: index, follow` — is untouched. Do not add `noindex` to `/` "temporarily".
- `make verify` checks the app's perimeter on the live site: `/app/` 200 with the
  `noindex` meta in the served HTML, `/app → /app/` 301, the app's CSS/JS and share
  templates served under the same CSP, a missing `/app/_astro/…` as a real 404, and the
  root `<head>` byte-identical to `index.html` (printed as a checksum). It fails loudly,
  and it fails until the app is deployed.
- Nothing about the app is submitted to Search Console or a card debugger as a page.

If ghazals are ever to be indexed, that is a new cycle with a data gate (every published فال
reviewed), real editorial text per page and a crawlable surface. Not a checkbox.

## Copy change checklist

- [ ] `<title>` and description still fit (~60 / ~155 chars) and match visible copy
- [ ] `og:title` / `og:description` still accurate; regenerate `og.png` if the promise changes
- [ ] JSON-LD `name`/`description` updated in the same commit
- [ ] `sitemap.xml` `<lastmod>` bumped
- [ ] `h1` unchanged unless the product name changes (then update brand mentions everywhere)
- [ ] No new keyword stuffing: one entity, honest claims
