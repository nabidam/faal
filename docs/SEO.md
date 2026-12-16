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
- **HTML is `no-cache`**; assets are cached 7–30 days. Deploys are visible on next request.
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
   - Done: the HTML-tag token is in `index.html` and deployed; the meta tag is served at
     `https://faal.navidam.ir/` (`grep google-site-verification`).
   - Remaining: click **Verify** in GSC. Keep the tag in the page — removing it unverifies.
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

The domain already has topical relevance; keep it by shipping pages that answer the
queries above:

| URL (suggested) | Target |
| --- | --- |
| `/` | فال حافظ — the product, with the divination flow above the fold |
| `/ghazal/{n}` or `/ghazal/{slug}` | each ghazal: text, meaning, vocabulary, related verses |
| `/fehrest` | فهرست غزلیات — crawlable index of all ghazals |
| `/about` | درباره فال حافظ، روش قرعه، منابع تصحیح |
| `/blog/…` | cultural/literary articles that earn links (e.g. «فال حافظ چگونه گرفته می‌شود») |

Then:

- Keep one `h1` per page, real text for every ghazal, `Article`/`CreativeWork` markup for
  ghazals if they are editorial, `BreadcrumbList` for the index → ghazal path.
- Persian slugs are allowed but percent-encoded; if you prefer Latin, use
  `/ghazal/{number}-{transliteration}` and keep Persian in the `h1`.
- Keep the sitemap complete (all ghazals) and split it if it exceeds 50k URLs.
- Add internal links: index ↔ ghazal ↔ related ghazals; keep the flow 3 clicks deep max.
- Measure: GSC impressions/clicks for the cluster, Core Web Vitals (field data), and
  indexed-page count after 4 weeks.

## Copy change checklist

- [ ] `<title>` and description still fit (~60 / ~155 chars) and match visible copy
- [ ] `og:title` / `og:description` still accurate; regenerate `og.png` if the promise changes
- [ ] JSON-LD `name`/`description` updated in the same commit
- [ ] `sitemap.xml` `<lastmod>` bumped
- [ ] `h1` unchanged unless the product name changes (then update brand mentions everywhere)
- [ ] No new keyword stuffing: one entity, honest claims
