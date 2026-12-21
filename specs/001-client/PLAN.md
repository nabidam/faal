# 001-client — the app: book, draw, page, share card

> **Change of direction, 2026-12-20.** The owner moved the app to the domain root and retired
> the coming-soon page; the app is now `index, follow`. Where this plan still says `/app/`,
> `noindex`, `base: '/app'`, a root page, or a two-sync deploy, the live system is the one in
> [AGENTS.md](../../AGENTS.md), [docs/DEPLOY.md](../../docs/DEPLOY.md) and
> [docs/SEO.md](../../docs/SEO.md). The draw contract and the requirements below are otherwise
> unchanged, and a draw is still URL-less.

## 1. Goal & kernel journey

**Core promise.** A visitor opens the book, makes a نیّت in silence, and reads one whole ghazal
of Hafez with its فال on a page that looks like the manuscript it came from; the result leaves the
site only as an image they made. One draw at a time, not a browsable divan: no ghazal address, no
history, no account, no stored نیّت. The root page keeps ranking; `/app/` is `noindex` while the
corpus is unreviewed.

**Kernel features (four).** Doorway (book → page), draw (dynamic, URL-less), reading surface (the
manuscript page: ghazal and its own فال page), share card (a chosen 9:16 template rendered to PNG).

**Kernel journey** — one visitor, one pass, 390×844 phone:

- **KJ1** Opens `/app/`: closed book, «نیّتت را در دل بگیر، سپس کتاب را بگشا», one tappable
  target. No video requested; nothing moves.
- **KJ2** Taps. The cover opens, the camera dives in and zooms: one 6.3 s clip (the three
  supplied shots joined), muted, «رد کردن» visible from the first frame.
- **KJ3** Last frame freezes, the page takes over, the number appears, couplets reveal inside the
  field as bayts — first hemistich right, second left; the page's controls sit on the fixed foot
  below the band, with no caption.
- **KJ4** Scrolls inside the field through the whole ghazal — no corpus ghazal leaves the band,
  the 25-couplet stress case does — then «تعبیر غزل» turns to the interpretation page (poem
  hidden, prose at the field's top, share at hand), and «فال دوباره» draws another: field scroll
  resets, the reader stays on the side they were reading, no reload, URL unchanged, no cinematic,
  no reveal replay.
- **KJ5** «ساخت تصویر»: a sheet lists the templates and previews the 9:16 card; «ذخیرهٔ تصویر»
  downloads a 1080×1920 PNG with matla, one فال sentence, number, wordmark, domain.
- **KJ6** Reloads: closed book, no cookie, no storage, no «آخرین فال شما» — the فال was an event,
  not a record.

## 2. Scope

**In.** Doorway (poster, tap, three clips, skip, reduced motion, repeat draw); draw (dynamic,
uniform over ghazals with a reviewed فال, no URL change, no storage, failure and retry);
manuscript page (the still whole, the poem's field inside its ornament, RTL bayts, a separate
فال page, controls on the fixed foot and no caption); reveal (identifier → staggered verses →
settled, once per entry, reduced-motion static state); share card (runtime manifest templates,
canvas renderer, PNG download, chooser dialog); corpus boundary (wire contract, fixtures adapter,
HTTP adapter, one contract suite);
shell, build, preview, deploy mapping, nginx caching; and the document corrections this cycle
makes false — `AGENTS.md`, `docs/ROADMAP.md` phases 3 and 5, `docs/SEO.md`, `docs/DATA.md` §7,
`docs/DESIGN.md`.

**Out.** Per-ghazal routes, sitemap growth, crawlable ghazal pages (decided against; recorded in
the roadmap); any backend service; audio, accounts, history, favorites, search, divan browsing,
word glossary, PDF, analytics, cookies, نیّت input, template upload; SEO beyond `noindex`;
replacing the root page; new artwork — every image is a supplied asset, unaltered apart from
recompression at the same ratio.

**Backlog** (named, not promised): more templates, «آداب فال», audio player, PDF, daily فال, PWA
offline, browse by radif.

## 3. Requirements

| ID | Requirement — acceptance example |
| --- | --- |
| R1 | **First paint is the book.** Lighthouse mobile, 390×844, compressed preview: LCP ≤ 2.5 s, CLS < 0.1, first-paint transfer ≤ 400 KB excluding video (§7 defines the sum). `npm run measure`. |
| R2 | **No video before intent.** On load the network log has zero `.mp4` requests; e2e route listener. |
| R3 | **Tap opens the book.** Tap starts the one doorway clip (`doorway.mp4`) inline and muted; its end enters the reading state. It is one asset and one request, not a chain: the three supplied shots are joined in the derivative, and the dead holds at the end of the second and third shots are trimmed (CONVENTIONS.md § Media). «رد کردن» is visible within 200 ms and reaches the reading state in ≤ 400 ms. |
| R4 | **Reduced motion is a path.** Under `prefers-reduced-motion: reduce` no `.mp4` is requested, the tap goes straight to the reading state, poetry in final state with no transition. |
| R5 | **The ritual runs once per page life.** After KJ3 a second draw skips both clips and sends the current `number` as `exclude`; a reload does not persist the flag. |
| R6 | **Only reviewed فال publishes.** `make app-fixtures` fails on a pair without a `reviewed` date; the renderer treats missing or non-ISO `faal.reviewed` as a contract violation (test injects one on both adapters); twenty draws each return a date. |
| R7 | **Nothing stored, nothing in the URL.** After KJ2–KJ5, `location.href` is unchanged and `localStorage`, `sessionStorage`, `document.cookie` are empty. |
| R8 | **The whole ghazal is readable — on one page.** Every corpus record (6–11 bayts) fits the field with no scroll at 320, 360, 390 and 640; each hemistich is one unwrapped line, poem body Mirza at line-height ≥ 1.6, bayt gap 0.3em, and `fitVerse()` fits the type to the page: 8–16 px, measured per record, with the stylesheet's `clamp(9px, 2.4vw, 1rem)` as the first-paint size. Two settings are measured and the larger wins — stacked (first hemistich flush right, second flush left on its own line, the owner's default) or paired (both on one line, the Ganjoor setting). The 25-couplet stress record may scroll: the field reaches its last couplet, the fixed foot keeps «تعبیر فال» at hand, `field.scrollWidth − field.clientWidth ≤ 1`. Owner amendment, 2026-12-19: the owner asked for larger poem type, so a page is fitted to its own page instead of holding one fixed size. |
| R9 | **No clipped text.** At 320 px every couplet and the field report `scrollWidth === clientWidth`; glyphs joined (screenshot comparison at 0.2 % tolerance). |
| R10 | **The card is a real image.** PNG exactly 1080×1920, `fal-hafez-<number>.png`, ≥ 80 KB, drawn with loaded web fonts, all text inside the template `field`. |
| R11 | **Templates are data.** Runtime files under `/app/templates/` listed in `index.json`; adding `<id>.png`, `<id>.json` and an index entry offers a template with no rebuild and no code change. A test installs a third and asserts three options. |
| R12 | **The app fails calmly.** Adapter rejecting: book stays shut, one Persian message and «تلاش دوباره», no unhandled rejection in the console. |
| R13 | **Production CSP holds.** Served by nginx (no `unsafe-inline`): zero CSP violations and zero `securitypolicyviolation` events per screen; no markup-level `style` attribute or inline `<style>` (CSSOM writes are allowed). Checked from U1. |
| R14 | **The app is the indexed site.** Superseded 2026-12-20 (see the note at the top): `/` returns 200 with `<meta name="robots" content="index, follow">`, a canonical URL and the `@graph`; robots and sitemap mention no ghazal URL; `/app/…` answers 301 to `/`. |
| R15 | **Keyboard only works.** Tab reaches skip, the field (a stop only while it actually scrolls, named), then the page's controls — «تعبیر غزل», the play trigger and «ساخت تصویر» on the ghazal page; «بازگشت به غزل», «فال دوباره», «ساخت تصویر» and «بستن کتاب» on the فال page — plus template radios, «ذخیرهٔ تصویر», close, each with a visible ring; Tab leaves the field; Escape closes; focus returns to the opener. |
| R16 | **The sheet is a dialog.** Native `<dialog>` (or `role="dialog"` + `aria-modal`), labelled by its heading, focus contained, background inert. |
| R17 | **The corpus is not bundled.** Gzipped JS for first paint ≤ 350 KB, at most the fixture records, never the divan. `npm run size`. |
| R18 | **The page is ready before the reveal.** The reveal waits for the still's `decode()` and `document.fonts.ready`; with the still's response delayed 1 s the poetry stays invisible, then reveals once, no flash of unstyled text. The still is requested at tap, not at load (R2). |
| R19 | **The reveal happens once.** Redraw, template change, dialog open/close or any re-render does not replay it; asserted by counting entries into `data-reveal`. |
| R20 | **No text over the ornament.** For every fixture including 25 couplets, every text rect lies inside the body field, and that field is ornament-free in the source image (measured x 3–97 %, y 24–78 %; the field is inset to 4.5–95.5 %, 24.5–77.5 %). The running head has its own measured gap between the top sprays (x 19.8–77 %, y 8–24 %; folio 24–76 %, 8.5–23 %), and the fixed foot a measured band above the bottom sprays (x 14–86 %, y 79.5–88 %; foot 16–84 %, top 80 %). Asserted in e2e at 320, 390, 768, 1440 and 844×390. |
| R21 | **Reveal is restrained and quick.** Identifier visible ≤ 350 ms after entry, last verse begins ≤ 1.7 s, motion is opacity plus ≤ 8 px Y only, background never animates. |
| R22 | **Content is not hardcoded.** Rendering a second fixture leaves none of the first record's text in the DOM; visible couplet count equals `couplets.length`. |
| R23 | **The page is whole.** At 320, 390, 768, 1440 and 844×390 the rendered still shows all four borders and all four corner sprays (no `cover`, no crop, no stretch): measured aspect 0.5625 ± 0.5 %, width ≤ viewport width, and no horizontal document scroll. |

## 4. Active risk modules

**UI-heavy.** Flows below; `client/DESIGN.md` carries tokens, contrast, geometry and motion, and
is passed to the gate with this plan.

### Screen A — Doorway (`/app/`)

Poster, نیّت line, tap target, footer. States: **idle**, **armed** (border warms, scale 1.012),
**loading** (the clip silent for 400 ms: «کتاب گشوده می‌شود…»), **error** (message + retry, book
shut), **reduced motion** (poster only). Target: `<button>`, ≥ 64 px, «گشودن دیوان».

### Screen B — Cinematic (transient)

Video, skip (inline, 44×44), 2 px gold progress hairline. States: **clip** (one asset, one
request), **skipped**, **autoplay refused** (→ reading), **reduced motion** (never shown). No
audio, controls or PiP.

### Screen C — The manuscript page

The still, whole, at `width: min(100vw, 640px)`, never cropped, stretched or tiled. The poem's
field sits over the blank centre — **x 4.5–95.5 %, y 24.5–77.5 % of the page box, inside the
measured ornament-free 3–97 % × 24–78 %** — and the page still keeps only the four corner
sprays. Each hemistich is `nowrap`, first flush right, second flush left. The default stacks the
two hemistiches on separate lines (owner, 2026-12-19); `fitVerse()` also measures the paired
Ganjoor setting (both on one line) and keeps whichever allows the larger type, because the stacked
setting is limited by height and the paired one by width. They are set in Mirza 400 with 0.3 em
between bayts in a block centred in the band. Every corpus ghazal fits without scrolling; only the
25-couplet stress record scrolls, and only at some viewports.

The running head (number + title, no rule) is a fixed folio above the field, in the narrower
clear gap between the top sprays (24–76 %, 8.5–23 %). The colophon is a second fixed band below
the field (16–84 %, top 80 %, inside the measured 14–86 % × 79.5–88 % band): the page's
controls — «تعبیر غزل», the icon-only play trigger and «ساخت تصویر» on the ghazal page, with no
caption (owner, 2026-12-19); «بازگشت به غزل», «فال دوباره» and «ساخت تصویر» on the فال page. The
page never moves; on a phone the document does not scroll either. Portrait is the designed
orientation.

Regions: the fixed folio, the field (bayts, or the فال prose on its own page), the fixed foot.
States: **preparing** (page painted, poetry invisible, no spinner), **identifier**,
**revealing**, **settled**, **drawing** (controls disabled, content kept, no skeleton, scroll
reset to 0), **error** (inline, content kept; if the still itself fails the ground is `--paper`
and the reveal proceeds), **overflow** (stress only: field scrolls, one quiet hint removed on
first scroll), **narrow** (window under 252 px, where the field drops under 240 px: one calm line
asking for portrait, poem still renders), **focus**, **reduced motion** (final at first paint),
and the **فال view** (poem hidden, the interpretation at the field's top, «بازگشت به غزل» beside
the share control; a redraw from it keeps the فال page, and «بستن کتاب» ends the ritual).

### Screen D — Share sheet

Heading, template radios with preview, live 9:16 preview, «ذخیرهٔ تصویر», close. States: **fonts
loading** (preview disabled), **ready**, **rendering** (non-blocking), **done** (brief, no
focus-stealing toast), **failed** (message + retry, preview kept), **focus** (first radio, Escape
closes, focus returns).

### External system — corpus API

One endpoint, no auth, no cookies, same origin (`connect-src 'self'`).

```http
GET /api/v1/draw?exclude=12
200 application/json
Cache-Control: no-store
```

```json
{
  "schema": 1,
  "corpus": "2026-12-19",
  "ghazal": {
    "number": 12,
    "title": "غزل شمارهٔ ۱۲",
    "metre": "مفاعلن فعلاتن مفاعلن فعلن",
    "couplets": [{ "first": "…", "second": "…" }],
    "attribution": { "edition": "ganjoor-495", "url": "https://ganjoor.net/hafez/ghazal/sh12" }
  },
  "faal": { "text": "ای صاحب فال، …", "source": "imported", "reviewed": "2026-12-19" }
}
```

`exclude` is optional; when present the server must not return that `number` — it is what makes
«فال دوباره» a different فال. `title` may be `null`; `couplets` is never empty. `attribution` and
`faal.source` stay in the record and on the wire; neither is printed any more — the owner asked
for no caption (2026-12-19). No other provenance field exists.

Errors: `404 no_ghazal`, `429 rate_limited` (+`Retry-After`), `503 unavailable`; body
`{"error":{"code":"…","message":"…"}}`. **Codes are canonical; `message` is diagnostic and never
shown** — the UI owns the Persian copy. `unavailable` and `rate_limited` retry once automatically,
honouring `Retry-After` (default 1.5 s), then offer «تلاش دوباره»; `no_ghazal` is manual only.
An 8 s timeout maps to `unavailable`. A contract violation — wrong or missing `schema`, empty
`couplets`, missing `faal.text`, or `faal.reviewed` absent / not ISO — aborts the draw.

Adapter seam, stated once:

```ts
export interface DrawOptions {
  /** The number «فال دوباره» must not return; sent as `?exclude=`. */
  exclude?: number;
  signal?: AbortSignal;
}

export interface Corpus {
  draw(options?: DrawOptions): Promise<DrawResponse>;
}
```

`fixtures.ts` reads `client/src/fixtures/corpus.json`, generated by `make app-fixtures` from
`data/hafez.json` + `data/faal.json` (30 reviewed pairs, orders 1–30; the generator fails on a
pair without `reviewed`), plus test-only `stress.json`. `http.ts` implements the contract over a
**same-origin path** (`/api/v1`) derived from `location.origin`; a cross-origin backend needs a CSP
amendment and is out of this cycle. **Verified fake:** `client/test/contract.test.ts` runs one
suite against fixtures and against the HTTP adapter pointed at a local mock server serving the
same fixtures.

**Test seams, stated once:** every build installs two documented, same-origin hooks —
`window.__faalDraw` (override the next draw: a payload, a `{fail}` code, or a pending promise)
and `window.__faalShare` (`list`, `render`, `download`). They exist so the e2e can reach content
the shipped fixtures do not carry (the 25-couplet stress record, a contract violation, an
unavailable draw) and so a failure path can be driven without a network. They are inert: no
network, no storage, no data of their own, and they are the only way a test can stand in front
of the adapter. A build flag to strip them in production is not part of this cycle.

## 5. Stack & dependencies

Astro 5 (`output: 'static'`, `base: '/app'`, `outDir: dist`) with `@astrojs/react` islands,
React 19, TypeScript 5. Plain CSS, app tokens, no CSS framework. Fonts from the root page's
`/assets/fonts` (no duplicate copies): Mirza 400 for the verse, Vazirmatn for text, Lalezar for
display — all SIL OFL 1.1, licences held by the owner (`LICENSES.md`). Node 24 / npm 11, `npm ci` with a committed lockfile.

**Why Astro:** emits a complete HTML shell as a static artifact under the current nginx model; a
Vite SPA cannot, Next.js would add a server. React owns only the doorway/draw island and the share
composer; the page and its reveal are markup plus CSS.

**Strategic (approved):** Astro + React integration, Playwright, `@axe-core/playwright`.
**Routine:** `sharp`, `vitest`, `@astrojs/check`.

**Assets.** `end_zoomed.jpg` (the last frame of the third clip) is the page, recompressed to
1280×2276 q74 (~264 KB, ratio 0.5625 preserved) and used whole — no crops, no derivatives, no
redraw. It is fetched when the cinematic starts, not at load, so the 6.3 s clip hides its
transfer and R18's decode gate costs the reader nothing. Because the sheet is zoomed to the
corner sprays, the field is 91 % × 53 % of the page: a 390 px phone gets a 355 × 368 px column,
one hemistich per line (or two when paired). Masters move to `client/media-src/` (never deployed);
ship `src/assets/media/doorway.mp4` (H.264, 720×1280, CRF 30, 30 fps, `faststart`, audio stripped;
6.3 s, the three supplied shots joined — imported, so Vite hashes it to
`/app/_astro/doorway.<hash>.mp4` and it is cached `immutable`), plus the unhashed
`assets/media/book-poster.jpg` and `page-still.jpg` (7 days), ≤ 1 MB for the clip.

**Share templates** are runtime files under `client/public/templates/` (Astro copies `public/` to
the app root, so they land at `/app/templates/`), not build inputs.

**Deploy.** (Historical; the live deploy syncs `client/dist/` → `$DEST/` — see
[docs/DEPLOY.md](../../docs/DEPLOY.md).) Exactly one thing publishes the app: a second rsync of
`client/dist/` → `$DEST/app/`. The root sync gains `--exclude='/client/'` and `--exclude='/app/'`, because it runs
`--delete-excluded` and would otherwise erase the deployed app and publish `client/test/`, the
fixture corpus and a duplicate `dist` at `/client/...`. The app sync runs **before** the root sync;
a failed app sync aborts the deploy. `make verify` gains `/app/` 200, the `noindex` meta and the
`/app → /app/` 301; `location ^~ /app/_astro/` uses `try_files $uri =404` so a missing hashed asset
never returns the root page as HTML.

## 6. Units

**U0 — Scaffold.** Deps and lockfile, `client/` tree, Astro config (`inlineStylesheets: 'never'` —
CSP forbids inline `<style>`), token sheet, `make app-fixtures` with `--check`, Makefile targets
(`app-setup`, `app-dev`, `app-build`, `preview`, `verify-app`), `scripts/preview.py --compress`
serving the repo at `/` and `client/dist` at `/app/`, `AGENTS.md` + roadmap corrections. Criteria:
`make verify-app` green on the shell (absent suites report and skip); `make app-fixtures --check`
clean; `/` and `/app/` serve 200.

**U1 — Walking skeleton (KJ1–KJ3).** Deps: U0. Doorway plays both clips, enters a reading state
rendering one fixture ghazal and فال as plain text on the still. Ugly is fine; fake is not.
Criteria: R2, R3, R13, R14, R17, and the fixtures build gate for R6; kernel e2e written here.

**U2 — The manuscript page.** Deps: U1. Still whole at the computed page box, field rect from the
measured paper, scroll region with keyboard access and reset, running head, bayt setting
(hemistiches unwrapped; stacked by default, paired when it fits larger), the فال as its own view,
fixed foot with the page's controls only (one on the ghazal, three on the فال), overflow
hint, narrow state, safe areas, 320 px check. Criteria: R8, R9, R20, R23.

**U3 — Reveal.** Deps: U2. Decode-and-fonts gate, identifier then verse stagger with capped delay,
once-per-entry state, no reflow, reduced-motion final state, CSS keyframes only. Criteria: R4, R18,
R19, R21; CLS contribution measured.

**U4 — Media and doorway motion.** Deps: U1. Re-encode and strip audio, poster, preload each next
clip during the previous one plus the page still at tap, skip, autoplay refusal, 400 ms loading
state, background never animated. Criteria: R1, R4; R2 network assertions.

**U5 — Draw state machine.** Deps: U1. `Corpus` seam in the island, in-place redraw, ritual flag,
`exclude` on redraw, in-flight abort, error/retry on A and C, no reveal replay. Criteria: R5, R6
(renderer gate), R7, R12, R22.

**U6 — Share composer.** Deps: U2. Runtime `index.json` and manifest loader, 1080×1920 layout, font
loading, RTL wrap with ZWNJ, PNG download. Criteria: R10, R11 (third template installed).

**U7 — Share sheet.** Deps: U6. Native dialog, labelled heading, focus containment and return,
Escape, template radios, progress and done states. Criteria: R15, R16.

**U8 — HTTP adapter and contract suite.** Deps: U5. `http.ts` with timeout and code mapping, mock
server, one suite against both adapters, mode switch. Criteria: suite passes twice; R12 holds
against HTTP.

**U9 — A11y and performance pass.** Deps: U3, U7. axe zero violations per screen state at 390×844
and 1440×900, Lighthouse budgets, keyboard script, labels for icon buttons. Criteria: R1, R15,
zero axe findings.

**U10 — Perimeter, docs, deploy.** Deps: U9. Built-HTML `noindex`, untouched robots/sitemap, nginx
snippets including the 301 and `_astro` 404, app-first deploy order, `make verify` extended with
`/app/` checks and a root-head checksum, remaining doc corrections. Criteria: R13, R14; deploy then
`make verify` green, `/app/` 200 `noindex`, root head checksum unchanged.

## 7. Verification contract

```
make verify-app
```

runs `npm ci` → `astro check` → `npm run build` → `make app-fixtures --check` → `npm run size` →
`npm run test:unit` → `npm run test:contract` → `npm run test:e2e` → `npm run a11y`; then once per
unit `brana-gate docs specs/001-client/PLAN.md client/DESIGN.md`.

`npm run size` fetches `/app/` and its first-paint subresources (HTML, CSS, JS, referenced fonts,
poster) from `scripts/preview.py --compress`, sums **gzipped** bytes, fails above 400 KB total or
350 KB JS (R1, R17). `npm run measure` runs Lighthouse mobile against the same server.

Kernel e2e is `client/test/kernel.spec.ts`, written when U1 lands, run on every unit. More e2e only
when a module demands it or the walkthrough finds a bug.

**Done** = verify green, kernel e2e green, R1/R17 measured and met, and the owner has walked §8 on
a build served from `client/dist` behind the real CSP header.

## 8. Walkthrough script

On the release build at `/app/`, phone first:

1. Load on Fast 3G: book appears, no `.mp4` in the network panel. (KJ1, R2)
2. Tap: cover opens, camera dives, skip visible at once; let it finish. (KJ2, R3)
3. Page takes over; number, then couplets one by one, فال after them. The whole manuscript is
   visible — four borders, corner brackets — nothing reversed. (KJ3, R18, R20, R21)
4. Read the longest ghazal: it fits the band on one page, each hemistich on one line, first on
   the right; the frame does not move, no horizontal movement, and nothing touches the ornament.
   Judge the fitted poem type on the 390 px page (11.3–16 px across the corpus, median 13.7) and
   at 320 (9.3–14.3 px); the owner chose fit over the old fixed floor. Then open «تعبیر فال»:
   poem gone, prose centred, share at hand.
   (R8, R20, R23)
5. «فال دوباره» twice: content changes, no reload, no video, URL unchanged, no reveal replay.
   (KJ4, R5, R7, R19)
6. Application panel: cookies and both storages empty. (R7)
7. «ساخت تصویر»: pick a template, save. PNG is 1080×1920, shaping correct, nothing outside the
   frame. (KJ5, R10, R11)
8. Reload: closed book, no trace of the last فال. (KJ6)
9. Edges: reduced motion → poster straight to the final page, no motion; delayed image → paper
   first, poetry after, no flash; Offline and forced adapter error → calm message + retry; 320 px →
   no horizontal scroll; keyboard only through skip, draw, share, radios, save, Escape. (R4, R12,
   R15, R16, R18)
10. Desktop 1440×900: page column centred on ink, field contains the text, same reveal, no
    horizontal scroll.
11. Root page unchanged at `/`; `/app/` is `noindex`; `/app` redirects to `/app/`. (R14)
