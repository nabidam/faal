# App design — the book, the page, the card

Scope: the app at `/`. The retired coming-soon page keeps its record in `docs/DESIGN.md`; this file
governs the app. Concept, extended: the page was one idea — «شب، مُهر، غزل». The app adds the
object it always implied: a book that opens into a page. Two grounds, one story — **night for
the doorway, paper for the reading**. No third surface.

The manuscript page is the supplied still, used as-is. No new artwork, no redraw, no gradient
over the writing area, no card around the poem.

## Tokens

Defined once in `client/src/styles/tokens.css`, consumed by the shell and both islands.

| Token | Value | Use |
| --- | --- | --- |
| --ink | #07060b | doorway ground, the ink around the page on desktop |
| --ink-800 | #0b0912 | insets on night |
| --text | #f4eedd | doorway copy |
| --text-soft | #cfc6b4 | نیّت line, secondary night copy |
| --text-muted | #a89f8f | night footer |
| --gold | #e3c078 | night accent, skip control, hairline |
| --paper | #e4d7bd | page-box ground behind the still while it decodes |
| --ink-brown | #2b2118 | couplets, فال body |
| --ink-soft | #5b4a35 | title, captions, card فال |
| --gold-paper | #68480f | ghazal number, links, focus ring on paper |
| --rule-paper | #a87f36 | rules and control underlines on paper, never text |
| --radius-sheet | 20px | share sheet corners |

Paper samples from the still measure `#dfd3b9` to `#e5d6c1` across the writing area and darken to
`#c6ab96` at the right edge; `--paper` sits inside that range and is the page box's own ground,
so the box is paper-coloured before the still paints and there is no flash of ink. The paper you
read on is always the photograph.

### Contrast (WCAG AA, computed)

| fg | bg | ratio | where |
| --- | --- | --- | --- |
| #2b2118 | #e4d7bd | 11.06:1 | couplets, فال body |
| #5b4a35 | #e4d7bd | 5.96:1 | title, foot, captions |
| #68480f | #e4d7bd | 5.85:1 | number, links, focus ring |
| #f4eedd | #07060b | 17.42:1 | doorway copy |
| #cfc6b4 | #07060b | 11.91:1 | نیّت line |
| #a89f8f | #07060b | 7.71:1 | night footer |
| #e3c078 | #07060b | 11.61:1 | night accent |

Every text pair on paper clears 4.5:1, including the 0.68 rem foot. `--gold #e3c078` on paper
computes 1.22:1 and is a rule colour only, never text. `--rule-paper #a87f36` is 2.7:1 on paper:
hairlines and frame rules only, never a glyph.

## Typography

Persian only, `lang="fa-IR"`, `dir="rtl"`. Mirza 400 sets the verse, Vazirmatn 300/400/700
sets everything else, Lalezar 400 the number, the wordmark and the card mark. Families load
from `client/public/assets/fonts`, served at `/assets/fonts` — no duplicate copies. All three are SIL OFL 1.1 and the
owner holds the licence for every face shipped (`LICENSES.md`).

| Role | Family / weight | Size | Notes |
| --- | --- | --- | --- |
| Couplet | Mirza 400 | fitted per page, 8–16 px | `clamp(9px, 2.4vw, 1rem)` is the first-paint size; `fitVerse()` sets the largest size the page allows, up to 16 px and never under 8; line-height 1.6, every hemistich `nowrap` |
| Couplet gap | — | 0.3em between bayts; `clamp(8px, 0.9em, 22px)` caesura when paired | bayts sit close; the block is centred in the band |
| Title | Vazirmatn 300 | 0.85rem | `--ink-soft`, at most one line, `text-wrap: balance` |
| Page title (h1) | Mirza 400 | clamp(1.75rem, 1.35rem + 1.5vw, 2.4rem) | the crawlable pages' h1 (`/ghazals/`, `/ghazal/<n>/`): the verse face at display scale, a 2.75rem gold rule under it, line-height 1.5 |
| فال body | Vazirmatn 300 | clamp(0.72rem, 3.9vw, 1.1rem) | line-height 1.9, centred in its own page's field |
| Running head | Vazirmatn 300 | 0.78rem | letterspacing 0.04em, `--ink-soft` |
| Ghazal number | Lalezar 400 | clamp(1.2rem, 1rem + 1.2vw, 1.45rem) | `--gold-paper`, in the fixed folio above the field, no rule under it |
| Doorway نیّت | Vazirmatn 300 | clamp(1rem, 0.95rem + 0.5vw, 1.18rem) | line-height 1.9, max 34ch |
| Card matla | Vazirmatn 400 | 48px in 1080 space | line-height 1.85, centred, ~22ch |
| Card فال | Vazirmatn 300 | 34px | line-height 1.9, centred, max 5 lines |
| Card mark | Lalezar 400 | 52px | `--gold-paper` |
| Card domain | Vazirmatn 400 | 26px | latin subset, `--ink-soft` |

Rules: no italic, no letter-spacing on body text, `text-wrap: balance` on couplets and the نیّت
line, ZWNJ preserved end to end, Persian digits in the UI (`غزل شمارهٔ ۱۲`), and **never**
truncate a couplet.

## The page surface

The still is the page, whole: never cropped, stretched, tiled, re-drawn or animated. It travels
only as far as the reader scrolls it. The reading surface is the **field**: a fixed rectangle over the still's blank centre, and
the poem scrolls *inside* it while the frame stays put. The page does not grow.

```
page box   width: min(100%, 640px)           ratio stays the still's own (0.5625)
           on desktop >=1024px also capped by (100dvh - safe areas) * 9 / 16,
           so the sheet is never taller than the window and the colophon is on screen
           height: auto                 -> 569 px at 320 wide, 900 px at 1440×900
body field x 4.5 %-95.5 %   y 24.5 %-77.5 %  overflow-y: auto, overscroll-behavior: contain
folio      x 24 %-76 %      y 8.5 %-23 %     the number and title, fixed above the field
foot       x 16 %-84 %      top 80 %         the page's controls, fixed below the field
```

**The field is measured, not assumed.** The page still (`page-still.jpg`) keeps only the four
corner sprays and the thin outer rule. A row-by-row scan of the still puts the body's clear
rectangle at x 3 %–97 %, y 24 %–78 %: nearly the whole column, between the top sprays and the
bottom sprays. The running head has its own measured gap between the two top sprays, x 19.8 %–
77 %, y 8 %–24 %; the colophon's band is x 14 %–86 %, y 79.5 %–88 %, where the bottom sprays
pinch in. The field, folio and foot each sit inside their rectangle; those numbers are the whole
geometry, they scale with the image, and they cannot drift at another viewport.

| page width | page height | body field | note |
| --- | --- | --- | --- |
| 240 | 427 | 218 × 176 | under the 240 px narrow threshold; portrait asked for |
| 320 | 569 | 291 × 302 | phone: every ghazal fits, 9.3–14.3 px poem type |
| 360 | 640 | 328 × 339 | |
| 390 | 693 | 355 × 368 | phone: every ghazal fits, 11.3–16 px poem type |
| 506 (1440×900 laptop) | 900 | 460 × 477 | the whole sheet is one viewport; no document scroll |

At 390 px the column is 355 px. The bayt is set the way a divan sets it — first hemistich flush
right, second flush left, each `nowrap` — either stacked on two lines or paired on one, whichever
lets the page carry the larger type (see **Couplets**).

**The size is fitted per page, not per stylesheet.** `fitVerse()` measures each hemistich's
natural advance at paint time (a Range over the text) and sets `--verse-size` on the field
(CSSOM, never an inline style attribute), so every ghazal is set as large as its own page allows:
9.3–14.3 px at 320, 11.3–16 px at 390, a median of 11.2 px and 13.7 px across the corpus.
`clamp(9px, 2.4vw, 1rem)` is only the first-paint size; 8 px is the hard floor and `1rem` the
ceiling, so a wide desktop field never sets the poem larger than the text around it and a page
never shrinks into illegibility. Fitting waits for `document.fonts.ready`, so the fallback face
is never measured and the poem never resizes under the reader after the swap.

Every one of the 30 corpus ghazals (6–11 bayts) fits on one page at 320, 360, 390, 640, 768 and
1440: no scroll, no hint. The bayts sit 0.3em apart in a block centred in the band, so a six-bayt
ghazal does not have to open out into the airy crawl of the first pass.

**The scroll case is the stress record only.** A 25-couplet ghazal (twice the corpus maximum)
fits at some viewports and scrolls at the narrowest, at the 8 px floor; the frame stays put and
the hint appears when it does. That is the honest limit of a fixed 9:16 page, and both branches
are tested explicitly rather than assumed away.

Why not grow the page: rendered from this still, a continued page puts the still's own bottom
border across the middle of the reading column and a stretched paper band reads visibly lighter
than the photo. A framed page that grows is a framed page with a border in the middle of it.

Why not `cover`: "fill the viewport" and "do not crop the border" cannot both hold at 390×844 —
filling the height needs 475 px of width and cuts 8.9 % off each side, through the entire
ornament. The image therefore spans the full width, the page box is the still's own box, and on
a viewport taller than the page the remainder is `--ink` above and below. The still's bottom 6 %
is already a dark table, so a page on ink reads as a manuscript on a night table, not as a
letterboxed video.

Implementation rules:

- The field is a scroll region: `overflow-y: auto`, `overscroll-behavior: contain`,
  `padding: 0.75 %` of the field. Nothing else on the page scrolls.
- The folio is outside that region: it is positioned in the top gap, stays at the top of the
  white space, and keeps the number and title visible.
- The foot is outside the field too, in the fixed clear band at the bottom (x 16 %–84 %, top
  80 %): the page's controls stay put while the poem scrolls, and no control floats over the
  ornament. It carries no caption — no «متن از گنجور», no source label, no edition (owner,
  2026-12-19).
- The field is keyboard-reachable (`tabindex="0"`, `role="region"`, `aria-label` «غزل» or
  «تعبیر فال») with a visible focus ring inside the paper. A scrollable region with no keyboard
  access is a defect, and Tab must leave it.
- Scroll offset resets to 0 on every draw and on every view change; a redraw never leaves the
  reader mid-page.
- When content overflows, one quiet line sits at the field's top («برای خواندن، درون صفحه
  بکشید»), `aria-hidden`, removed on the first scroll, never re-added within the same reading.
  No corpus ghazal overflows; the stress record does.
- Below a 252 px window the field drops under 240 px and the page shows one calm line asking for
  portrait; the poem still renders and scrolls.
- No gradient, mask, fade or shadow inside the field. Text is clipped by the field's rect like
  text at the edge of a page, nothing else.

## Reveal

The reveal is CSS on the poetry, never on the page. Gate: the still has decoded
(`img.decode()`) and `document.fonts.ready` has resolved, then a single `data-reveal="running"`
attribute starts it. Entering the reading state is the only trigger; redraws, sheet open/close,
resize and any re-render do not replay it (a boolean lives in the island, not in CSS alone).

| Step | Element | Motion | Start | Duration |
| --- | --- | --- | --- | --- |
| 0 | still + paper | none — already painted | — | — |
| 1 | number | opacity 0→1 | 0 ms | 220 ms |
| 2 | title | opacity 0→1, Y 6→0 | 220 ms | 320 ms |
| 3 | couplet 0 | opacity 0→1, Y 8→0 | 500 ms | 420 ms |
| 4 | couplet i | same | 500 + min(i × 140, 1100) ms | 420 ms |
| 5 | foot | opacity 0→1 | after the last couplet, +120 ms | 300 ms |

The فال is no longer part of the entrance: it has its own page, turned to after the reveal has
settled, and it fades in on its own over 220 ms. `--after-poem` is computed from the couplet
count with `:has()` (one rule per count up to the 8-couplet cap), so the foot arrives 1.04 s
after a one-bayt poem's start and 2.14 s after a long one, with no JavaScript clock.

The identifier's fade is 220 ms, not 300, because R21's 350 ms budget is measured from entry
to *fully* visible: it also contains the page's first layout (≈40 ms before the animation's
clock starts) and a frame of sampling. At 300 ms that arithmetic measured 329 ms normally
and 364 ms on a loaded machine. The delay cap is deliberate: without it a 25-couplet ghazal
takes 4 s to finish revealing. With
it, the last verse starts at 1.6 s at worst and the poem is fully readable before 2 s. Every
element occupies its final box from the first frame, so nothing reflows (CLS 0 from the reveal).

The stagger runs inside the field, so most of it happens below the fold and the reader only sees
the first couple of steps — that is the point: the poem arrives without the reader being made to
wait for a curtain. If the still itself fails to decode, the ground falls back to `--paper`, the
reveal still runs, and the page carries the same calm message and retry as a failed draw.

Under `prefers-reduced-motion: reduce` the gate is bypassed: all poetry is painted in the final
state at first paint, no video is requested, and no transition is defined. Under
`prefers-contrast: more`, `--ink-soft` darkens one step and `--rule-paper` strengthens.

## Components

**Doorway.** Poster of the closed book at 78vh on desktop, full-bleed on mobile; نیّت line; the
book is a `<button>` labelled «گشودن دیوان» with a 64 px hit area; the image is `alt=""`. The
night ground carries no selling line: it holds the نیّت heading, the instruction, and one other
control, «درباره‌ی فال حافظ» — a quiet gold text link to the explainer, which keeps its own 44 px
height without painting a button. What a draw gives is said in the head (title, description,
JSON-LD), where the crawler and the search result read it. The door has three states: **idle** (a
quiet `--text-muted` rule and `--text` label), **armed** (while pressed:
the rule and label warm to `--gold` over an `--ink-800` inset, and the target lifts by 1.012 in
180 ms), and **loading** (400 ms on the shut book, the target and the link gone, the poster
unchanged). Nothing on the night ground animates on its own — no looping glow, no drifting
gradient.

On a phone held sideways the two bands are one line deep, so the frame turns with the device: the
poster keeps the whole height at the inline-end, its edges dissolved in the same candlelit
vignette, and the copy column takes the ink beside it — nothing is painted on the cover.

**Cinematic.** One `<video>` element for the whole ritual (the cover, the dive and the zoom are
joined into a single asset), `playsinline muted`, no audio, no controls, no PiP; skip is the first
focusable element in the layer, 44×44 px, always visible — including the loading state before the
clip starts; a 2 px gold progress hairline at the top of the layer, its length following actual
playback and running from the right; the clip is mounted and its bytes requested at the tap, never
at load; `play()` rejection goes straight to the page. The supplied shots are trimmed of their
dead holds and encoded at 1.5×/1.5×/1.75× shot by shot, so the ritual is 6.3 s in one request
instead of 10 s in three.

**Running head.** Number on its own line in Lalezar, title below it in one line, no rule under
either (the owner removed the underline). It sits in the top gap between the two corner sprays,
outside the field's scroll flow: the number stays at the top of the white space while the poem
scrolls, and it costs the poem none of the body field's height.

**Couplets.** A `<div>` per bayt, a `<span>` per hemistich, first flush right, second flush
left. Every hemistich is `nowrap` — it is one printed line, never a ragged split.

**Two settings, chosen by the fitted size.** The default (owner, 2026-12-19) stacks a bayt's two
hemistiches on separate lines, so a line needs only half the column's width and the type can grow
— 14 of the 30 corpus ghazals take it at 390: every 7-bayt ghazal (14.24 px), the 6-bayt one at
the 16 px ceiling, and 3 of the eight 8-bayt ones. `fitVerse()` also measures the paired setting
(both hemistiches on one line, the Ganjoor look), which halves the block's height instead, and
keeps whichever allows the larger type for that page: a 9–11 bayt ghazal is bound by height, so
stacking would shrink it and paired wins. Mirza sets both; the block is centred in the band with
0.3em between bayts — dense, not spread out.

**فال.** Its own page, reached by «تعبیر غزل» from the ghazal: the poem is hidden and the
interpretation takes the field, starting at the field's top the way a manuscript writes. Its
type is sized off the page box (`cqi`), not the viewport, so the measure stays near 44 characters
at every width: 14 px at 320, 16–17 px at 390, 21–22 px at the 640 cap. The printed appendix's
opening «ای صاحب فال،» is set on its own line — presentation only, the text is untouched — and
the block carries no rule above it. «بازگشت به غزل» turns back; «فال دوباره» draws a new فال and
keeps the reader on the فال page; «ساخت تصویر فال» opens the studio; «بستن کتاب» ends the ritual
and returns to the shut book.

**Export invitation.** Ten seconds into the فال page, and only then, one suggestion joins the
oracle's own flow: a compact parchment card after the فال text and before «بستن کتاب» — its real
Heritage template thumbnail, «فال قشنگت رو نگه دار», «به شکل یک تصویر زیبا ذخیره یا به اشتراک
بگذار», the same «ساخت تصویر فال» door, «دوباره نشان نده», and a close control. It is never
modal, never opens the sheet by itself, and never sits on a line: the field simply grows and the
reader can scroll to it. It appears once per reading session, is retired when dismissed or when
the sheet opens (so a reader who already shared is never asked), and starts over when the book is
closed. Its entrance is one 240 ms fade and a 6 px rise, `none` under reduced motion. Only
«دوباره نشان نده» is remembered, and only when the card is retired with the box checked: one
`localStorage` boolean (`faal.invitation.opt-out`), never the نیّت, the draw or anything about the
reader; a blocked storage surface degrades to the session.

**Foot.** A fixed colophon in the clear band below the field (x 16 %–84 %, top 80 %), not part
of the field's flow: the page's controls only. On the ghazal page that is «تعبیر غزل», the
icon-only play trigger and «ساخت تصویر فال», which carries the real Heritage preview as its
leading mark; on the فال page it is «بازگشت به غزل», «فال دوباره» and «ساخت تصویر فال». The
export control's supporting line («فال خودت رو به یک تصویر زیبا تبدیل کن») sits under the row
only at a container ≥480 px; narrower phones keep the thumbnail and the label and give the line
back to the poem. No caption, no source label, no edition (owner, 2026-12-19). Text-first with
a 1.5 px rule, not filled chips; share is primary on the فال page. Every control is a 44 px
target, the three sit at least 20 px apart (12 px under 360 px, so the longer label still fits
one line), and «فال دوباره» starts a second group so the irreversible redraw is not beside the
safe way back. Nothing is placed on the ink or on the ornament, so the artifact stays pure at
every viewport and no control floats over the page.

**Share sheet.** Native `<dialog>`; bottom sheet on mobile (radius 20 px top), centred 720 px
panel on desktop; backdrop `rgba(7,6,11,0.62)`; template radios show a check, not only a gold
border; preview keeps exactly 9:16.

## Share card contract

A template is a PNG plus a manifest, fetched at runtime from `/templates/` — not imported at
build time, so dropping a file adds a template with no rebuild and no code change.

`index.json` is `{"templates": ["end-frame"]}`; each `<id>.json` is:

```json
{
  "id": "end-frame",
  "image": "end-frame.png",
  "size": [1080, 1920],
  "field": [279, 445, 836, 1509],
  "slots": {
    "number":   { "box": [379, 445,  357, 70],  "size": 34, "lineHeight": 1.2,  "color": "#725019", "font": "lalezar-400" },
    "matla":    { "box": [299, 531,  517, 420], "size": 48, "lineHeight": 1.85, "color": "#2b2118", "font": "vazirmatn-400" },
    "faal":     { "box": [319, 967,  477, 400], "size": 34, "lineHeight": 1.9,  "color": "#5b4a35", "font": "vazirmatn-300", "maxLines": 5 },
    "wordmark": { "box": [339, 1383, 417, 66],  "size": 52, "lineHeight": 1.1,  "color": "#725019", "font": "lalezar-400" },
    "domain":   { "box": [339, 1461, 417, 44],  "size": 26, "lineHeight": 1.2,  "color": "#5b4a35", "font": "vazirmatn-400" }
  }
}
```

`box` is `[x, y, w, h]` in card pixels, left-to-right; text is centred (`textAlign: center`,
`direction: rtl`). `field` is `[x0, y0, x1, y1]`, the area no text may leave — on this template it
is the still's own measured ornament-free rectangle (25.8–77.4 % × 23.2–78.6 % of 1080×1920), so
the card inherits the page's geometry instead of a second opinion about it. Every slot box in the
manifest is inside it, and a template whose slots escape its field is a manifest error the
renderer must reject, not paint. Wrapping is by word with
`measureText`; the only ellipsis in the product is the card's `maxLines`, because a card cannot
scroll. Fonts load through `FontFace` and `document.fonts.ready` is awaited; a missing face is a
hard error, never a silent fallback to Tahoma.

The first template derives from `end_frame.jpg` at 1080×1920; `field` is that still's measured
ornament-free rectangle, `[279, 445, 836, 1509]` in card pixels, and the slots are sized to it
(48 px matla, 34 px فال, ~22–25 characters a line). It ships at
`client/public/templates/end-frame.png` with its manifest beside it.

## Accessibility decisions

- Doorway target is a `<button>` with a 64 px hit area; the book image is decorative.
- Skip is a real button, first in DOM order inside the cinematic layer, visible from frame one.
- The poem is ordinary selectable text in a `<div>` with `lang="fa"`; no canvas, no SVG text.
- The field is a scroll region, and it is a Tab stop only while it actually scrolls (its content
  is taller than its box); a record that fits is read straight on. It is named by the running
  head through `aria-labelledby`, not by a second copy of the same words. The reading order is
  the field when scrollable, then the page's controls — three on the ghazal page and three on
  the فال page. It must not trap the keyboard: Tab leaves it.
- Turning to the فال page moves focus to the heading, which names the side that arrived, and
  writes nothing to the live region: the turn is heard once. The live region is the redraw's
  channel only.
- After a draw, focus moves to the ghazal heading (`tabindex="-1"`) and a polite live region
  announces «فال تازه» with the new number, so a repeated «فال تازه» is still a change. Focus
  movement does not scroll the page under the reader. A redraw keeps the side the reader is on,
  so the فال page shows the new interpretation.
- «بستن کتاب» closes the book from the فال page: the record is dropped, the doorway returns, and
  focus goes back to «گشودن دیوان».
- Every reveal element's first paint is its final state for assistive tech: opacity animation
  only, `animation-fill-mode: backwards`, no `visibility: hidden` on paragraphs that a screen
  reader should read immediately.
- The share sheet is a native `<dialog>`: `showModal()` provides the focus trap and inert
  background; Escape and the close button share one path; focus returns to «ساخت تصویر».
- Selected template is conveyed by a check mark plus `aria-checked`, not by gold alone.
- Errors name cause and recovery in one Persian sentence («فال نیامد. دوباره بکوشید.»).

### فهرست غزل‌ها — the index (`/ghazals/`)

The one place the divan is listed, and it is still a فهرست, not a browse surface: night ground,
zero JS, real links only. Its shape is a printed table of contents.

- **Ranges of fifty** with a real `h2` rubric («غزل ۱ تا ۵۰») as a running head: sticky under
  the top edge at every width, with the range on the inline-start and «بالا» on the inline-end,
  so a 437-row page has chapters on a phone as well as on a desktop, and a screen reader has
  headings. Each section is `tabindex="-1"`, so a jump lands focus, not just scroll.
- **A jump key** of the ten ranges under the header: one ruled band of equal cells (10 on desktop, 5 on
everything narrower), hairlines shared between cells, not ten bordered chips. Its labels are Persian
  numerals in RTL order — never `dir="ltr"`, which puts the range's end at the reading edge.
- **The numeral rail** in Lalezar 400, gold, numeral only. This is the folio number the reading
  page gives the same ghazal; «غزل» is carried by the row link's `aria-label`.
- **The bayt** in Mirza, one size for both halves: first hemistich flush start, second flush end
  from 1024px where the column can hold it; the first hemistich alone below that. Not a headline
  and a muted deck — the reading page's bayt, one scale down.
- **Two columns from 1024px** — an index is the one page where scan density is the design.
- **The row is one link.** An empty `<a>` stretched over the row carries the name «غزل ۳۰۲» and
  44px of target, while the verse stays ordinary text beside it; a chevron appears on the pointer
  only, because 437 permanent chevrons are noise, not an affordance.
- **Each row is anchored** (`#ghazal-<n>`) and marked with `:target` — tint, full hairline and
  numeral — so the reading page's back link returns to a row that announces itself.
- **The numbers are not a sequence.** 58 ghazals have no reviewed فال and are absent; the page
  says so in one line, once. Never hide the gaps, never invent the missing entries.

## Do / Don't

- Do keep two grounds: night for the doorway, paper for the page.
- Do keep the still whole: aspect ratio, four borders, corner brackets, untouched.
- Do let the poem scroll inside the field when a record genuinely overflows (the stress case);
  no corpus ghazal does, because fit was the owner's bar.
- Do keep the controls on the fixed foot, in its clear band, so nothing ever floats over the
  page ornament and the share control never scrolls away with the poem.
- Don't shrink the poem below 0.55 rem to win a fit: that is the floor the owner accepted, and
  it applies only to the poem; everything else keeps its own minimum.
- Don't use `background-size: cover` on the still, `background-attachment: fixed`, or a
  full-bleed `object-fit: cover` — each one either crops the border or breaks the field.
- Don't set gold text on paper, on the card, or in the sheet.
- Don't wrap the poem in a card, a panel, or a gradient.
- Don't animate, tile, crop, stretch or re-compose the page; only the poetry reveals.
- Don't put a border or a horizontal rule across the middle of the reading column — that is what
  a "continued page" looks like once it is rendered from this still.
- Don't replay the reveal on redraw, resize, or re-render.
- Don't put a countdown, streak badge, newsletter box or social icons on the app.
- Don't animate `width`, `height`, `top` or `left`.
- Don't render the whole divan into the bundle to make the draw "instant".
