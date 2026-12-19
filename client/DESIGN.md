# App design — the book, the page, the card

Scope: `/app/` only. The coming-soon page keeps its record in `docs/DESIGN.md`; this file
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
| --gold-paper | #725019 | ghazal number, links, focus ring on paper |
| --rule-paper | #a87f36 | rules and the hairline above the فال, never text |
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
| #725019 | #e4d7bd | 5.13:1 | number, links, focus ring |
| #f4eedd | #07060b | 17.42:1 | doorway copy |
| #cfc6b4 | #07060b | 11.91:1 | نیّت line |
| #a89f8f | #07060b | 7.71:1 | night footer |
| #e3c078 | #07060b | 11.61:1 | night accent |

Every text pair on paper clears 4.5:1, including the 13 px foot. `--gold #e3c078` on paper
computes 1.22:1 and is a rule colour only, never text. `--rule-paper #a87f36` is 2.7:1 on paper:
hairlines and frame rules only, never a glyph.

## Typography

Persian only, `lang="fa-IR"`, `dir="rtl"`. Vazirmatn 300/400/700 for text, Lalezar 400 for the
number, the wordmark and the card mark. Families load from the root page's `/assets/fonts` —
no duplicate copies.

| Role | Family / weight | Size | Notes |
| --- | --- | --- | --- |
| Couplet | Vazirmatn 400 | clamp(1rem, 0.97rem + 0.28vw, 1.12rem) | line-height 1.72, one hemistich per line, no ch cap |
| Couplet gap | — | 0.55em | one compact gap between couplets |
| Title | Vazirmatn 300 | 0.85rem | `--ink-soft`, at most one line, `text-wrap: balance` |
| فال body | Vazirmatn 300 | clamp(1rem, 0.97rem + 0.2vw, 1.05rem) | line-height 2, 21–28ch |
| Running head | Vazirmatn 300 | 0.78rem | letterspacing 0.04em, `--ink-soft` |
| Ghazal number | Lalezar 400 | 1.6rem | `--gold-paper`, in the fixed folio above the field |
| Attribution | Vazirmatn 300 | 0.78rem | `--ink-soft`, after a hairline |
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
page box   width: min(100vw, 640px)          ratio stays the still's own (0.5625)
           height: auto                 -> 693 px at 390 wide, 1138 px at 640
body field x 4 %-96 %       y 29 %-70.2 %    overflow-y: auto, overscroll-behavior: contain
folio      x 24 %-76 %      y 8.5 % down     the number and title, fixed above the field
```

**The field is measured, not assumed.** The zoomed still (`end_zoomed.jpg`, the last frame of
the third clip) keeps only the four corner sprays and the thin outer rule. Samples across the
sheet put the body's clear rectangle at x 3.8 %–96.8 %, y 28.8 %–70.4 %: nearly the whole
column, between the top sprays and the bottom sprays. The running head cannot use that full
column at the very top, so it has its own measured gap between the two top sprays, x 23.5 %–
76.5 %, y 8 %–24 %. The field and the folio each sit about 0.2 points inside their rectangle;
those numbers are the whole geometry, they scale with the image, and they cannot drift at
another viewport.

| page width | page height | body field | note |
| --- | --- | --- | --- |
| 240 | 427 | 221 × 176 | under the 240 px narrow threshold; portrait asked for |
| 320 | 569 | 294 × 234 | phone: one hemistich per line, ~4 couplets |
| 360 | 640 | 331 × 264 | |
| 390 | 693 | 359 × 286 | phone: one hemistich per line, ~5 couplets |
| 640 (desktop cap) | 1138 | 589 × 469 | document also scrolls 238 px |

At 390 px the column is 359 px, so a 36-character hemistich sets on **one** line at 16–17 px
and a couplet is about 59 px: the window holds five couplets of the median eight, and the poem
is 1.6 screens instead of the old ~7. The head is no longer part of the scroll region, so its
height costs the poem nothing. The phone setting stays deliberate: never below 16 px, 1.72
line-height, no shrinking type to squeeze more in.

**Why not one screen for every ghazal.** A 25-couplet ghazal is twice the median; at a readable
16 px it cannot fit 286 px without shrinking below the accessibility floor. The field scrolls,
the frame stays put, and the controls arrive at the foot. That is the honest limit of a 9:16
page on a 390 px phone.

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
  `padding-inline: 3.5 %` of the field, `padding-block: 2.5 %`. Nothing else on the page scrolls.
- The folio is outside that region: it is positioned in the top gap, stays at the top of the
  white space while the poem scrolls, and keeps the number visible.
- The field is keyboard-reachable (`tabindex="0"`, `role="region"`, `aria-label` «غزل») with a
  visible focus ring inside the paper. A scrollable region with no keyboard access is a defect,
  and Tab must leave it.
- Scroll offset resets to 0 on every draw; a redraw never leaves the reader mid-page.
- When content overflows, one quiet line sits at the field's top («برای خواندن، درون صفحه
  بکشید»), `aria-hidden`, removed on the first scroll, never re-added within the same reading.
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
| 5 | فال | opacity 0→1 | after the last couplet, +120 ms | 360 ms |
| 6 | foot | opacity 0→1 | +120 ms | 300 ms |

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
book is a `<button>` labelled «گشودن دیوان» with a 64 px hit area; the image is `alt=""`. It has
three states: **idle** (a quiet `--text-muted` rule and `--text` label), **armed** (while pressed:
the rule and label warm to `--gold` over an `--ink-800` inset, and the target lifts by 1.012 in
180 ms), and **loading** (400 ms on the shut book with «کتاب گشوده می‌شود…», the target disabled,
the poster unchanged). Nothing on the night ground animates on its own — no looping glow, no
drifting gradient.

**Cinematic.** Three chained `<video>` elements (cover, dive, zoom), `playsinline muted`, no audio,
no controls, no PiP; skip is the first focusable element in the layer, 44×44 px, always visible —
including the loading state before clip one starts; a 2 px gold progress hairline at the top of
the layer, its length following actual playback and running from the right; each next clip is
mounted and its bytes requested while the previous one plays, never at load; `play()` rejection
goes straight to the page. The supplied 5 s + 5 s clips are encoded at 1.25× and the 3 s zoom at
1.5×, so the ritual is 4 + 4 + 2 s: ten seconds, the length it had before the third clip.

**Running head.** Number on its own line in Lalezar, title below it in one line, a 1 px rule
under both. It sits in the top gap between the two corner sprays, outside the field's scroll
flow: the number stays at the top of the white space while the poem scrolls, and it costs the
poem none of the body field's height.

**Couplets.** A `<div>` per couplet with two `<span>`s (first, second hemistich) separated by a
block gap, not by punctuation. The couplet is one selectable text block — copying a ghazal must
not interleave the hemistiches.

**فال.** A hairline rule, then the text, set slightly smaller and wider-tracked than the poem.
No panel, no background fill, no border, no quote glyphs. It is the same page.

**Foot.** The end of the field's flow, after the فال: a hairline, attribution (`متن از گنجور` +
link), the source label, then the two controls «فال دوباره» and «ساخت تصویر». Text-first with a
1.5 px rule, not filled chips; share is primary. Nothing is placed on the ink or on the
ornament, so the artifact stays pure at every viewport and no control floats over the page.

**Share sheet.** Native `<dialog>`; bottom sheet on mobile (radius 20 px top), centred 720 px
panel on desktop; backdrop `rgba(7,6,11,0.62)`; template radios show a check, not only a gold
border; preview keeps exactly 9:16.

## Share card contract

A template is a PNG plus a manifest, fetched at runtime from `/app/templates/` — not imported at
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
`client/public/app/templates/end-frame.png` with its manifest beside it.

## Accessibility decisions

- Doorway target is a `<button>` with a 64 px hit area; the book image is decorative.
- Skip is a real button, first in DOM order inside the cinematic layer, visible from frame one.
- The poem is ordinary selectable text in a `<div>` with `lang="fa"`; no canvas, no SVG text.
- The field is a scroll region and therefore focusable with an accessible name; the reading
  order is field, then the foot's controls. It must not trap the keyboard: Tab leaves it.
- After a draw, focus moves to the ghazal heading (`tabindex="-1"`) and a polite live region
  announces «فال تازه» with the new number, so a repeated «فال تازه» is still a change. Focus
  movement does not scroll the page under the reader.
- Every reveal element's first paint is its final state for assistive tech: opacity animation
  only, `animation-fill-mode: backwards`, no `visibility: hidden` on paragraphs that a screen
  reader should read immediately.
- The share sheet is a native `<dialog>`: `showModal()` provides the focus trap and inert
  background; Escape and the close button share one path; focus returns to «ساخت تصویر».
- Selected template is conveyed by a check mark plus `aria-checked`, not by gold alone.
- Errors name cause and recovery in one Persian sentence («فال نیامد. دوباره بکوشید.»).

## Do / Don't

- Do keep two grounds: night for the doorway, paper for the page.
- Do keep the still whole: aspect ratio, four borders, corner brackets, untouched.
- Do let the poem scroll inside the field; the field holds 359×286 on a 390 px phone and a long
  poem needs more, so the field is the scroll region and the page never moves.
- Do keep every control inside the field's flow, so nothing ever floats over the page.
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
