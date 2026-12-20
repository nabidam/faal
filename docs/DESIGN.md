# Design notes — the retired coming-soon page

> Historical record. The app took the domain root on 2026-12-20; the live design is
> described in [../client/DESIGN.md](../client/DESIGN.md). The tokens below moved to
> `client/src/styles/tokens.css`.

## Concept

«شب، مُهر، غزل» — a page that feels like opening a small illuminated manuscript at night:
deep ink ground, warm gold ink, one hairline frame with manuscript corners, one verse in
the middle, and type doing the ornament work instead of pictures.

The composition is vertical and symmetrical (appropriate for Persian classical layout):
eyebrow → wordmark → promise → state pill → verse → three features → imprint. Everything is
centred, so the page reads as a single object rather than a landing page.

## Tokens

Defined once in `assets/css/main.css` under `:root`, consumed everywhere.

| Token | Value | Use |
| --- | --- | --- |
| `--ink-900` | `#07060b` | page ground |
| `--ink-800` / `--ink-700` | `#0b0912` / `#120e1c` | icon tile, card grounds |
| `--gold-50` … `--gold-600` | `#fbf3dc` → `#a87f36` | wordmark gradient, rules, accents |
| `--text` | `#f4eedd` | primary copy |
| `--text-soft` | `#cfc6b4` | tagline, footer note |
| `--text-muted` | `#a89f8f` | feature body, imprint |
| `--line` / `--line-strong` | gold @22% / 42% | frame, verse rules, pill border |
| `--surface` | warm white @2.8% | feature cards |
| `--radius-md` | 16px | cards |
| `--frame-inset` | `clamp(10px, 1.6vw, 22px)` | frame distance from viewport |

Contrast (computed against the darkest ground): body `--text` ≈ 16:1, `--text-soft` ≈ 11:1,
`--text-muted` ≈ 6.5:1 on cards, gold `#e3c078` ≈ 10:1, gold `#a87f36` used only for
non-text rules. All body pairs clear WCAG AA.

## Typography

| Role | Family | Size | Notes |
| --- | --- | --- | --- |
| Wordmark `/h1` | Lalezar 400 | `clamp(3.6rem, 1.6rem + 11.5vw, 8.4rem)` | gold gradient fill, line-height 1.06 |
| Eyebrow | Vazirmatn 300 | 0.72–0.84rem | letterspaced, flanked by hairline rules |
| Tagline | Vazirmatn 300 | ~1–1.18rem | 1.9 line-height, max 34ch |
| Verse | Vazirmatn 400 | ~1–1.32rem | 2.15 line-height, `--gold-100` |
| Feature title | Vazirmatn 700 | 0.95rem | `--gold-100` |
| Feature body | Vazirmatn 300 | 0.83rem | 1.85 line-height, muted |
| Imprint | Vazirmatn 300 | 0.76rem | tabular-ish spacing |

Rules: no italic (meaningless in Persian), no letter-spacing on body text, `text-wrap:
balance` on the tagline/verse/title so lines break by meaning, ZWNJ preserved.

Fonts load from `/assets/fonts` with `unicode-range` split, so a Persian-only render never
downloads latin glyphs and vice versa. The coming-soon page uses Vazirmatn 300/400/700 +
Lalezar 400 only. `mirza-arabic-400.woff2` also sits there and is the app's verse face
(`client/DESIGN.md` § Typography); this page never requests it. All three families are SIL
OFL 1.1 — see `LICENSES.md`.

## Layout

- Single column, `max-width: 1080px`, centred, `100dvh` minimum, `justify-content: center`.
- One hairline frame inset from the viewport, `position: absolute` on the body so a longer
  mobile page keeps the frame around all content (not a fixed overlay).
- Three feature cards on ≥761px, one column below; 4/8 rhythm through `clamp()` values.
- Mobile: 30px corner ornaments, single-column cards, no horizontal scroll down to 320px.

## Ornament and depth

- Rosette: one inline SVG (rings + 16-point stars), 16% opacity, 220s rotation — slow
  enough to read as still; it is the only "background illustration".
- Two blurred radial glows (gold top, plum bottom) drift on 26s/32s cycles.
- Grain: SVG `feTurbulence` data-URI at 5% — kills banding on the gradients.
- Vignette keeps the centre readable and the edges dark.

All of the above is `aria-hidden`, `pointer-events: none`, transform/opacity only.

## Components

**Status pill** — 999px radius, gold @8% fill, 42% border, 7px pulsing dot with a 2.8s
expanding ring. Text `به‌زودی`.

**Verse block** — `border-block` hairlines plus two short gradient rules at top/bottom
centre; attribution in muted small caps-ish with an em dash. It is a `<blockquote>` with a
`<footer>` cite, so it is semantic, not decoration.

**Feature card** — 1px gold @14% border, 16px radius, 36px circular icon tile with a radial
gold wash, 1.5px stroke SVG. Icon sits at the inline start (right, in RTL).

**Frame corners** — 46px (30px mobile) SVG L-arcs, doubled line, terminating dots; placed
physically (`left/right`) so RTL cannot flip them.

## Motion

| Element | Motion | Timing |
| --- | --- | --- |
| Content entrance | `rise` (opacity 0→1, +14px) | 760ms ease-out, 20–470ms stagger, backwards fill |
| Glows | slow drift/scale | 26s / 32s alternate |
| Rosette | rotation | 220s linear |
| Status dot | pulse ring | 2.8s infinite |
| Cards (hover) | border + 2px lift | 220ms |
| Focus ring | 2px gold outline, 3px offset | instant |

No JS involved: entrance is CSS-only so content never flashes hidden. Under
`prefers-reduced-motion: reduce` all animation/transition durations collapse to 0.01ms and
the reveal is final-state.

## Accessibility decisions

- Decorative layers (`backdrop`, `frame`, rosette, icons) are `aria-hidden`, and the frame
  is `pointer-events: none`.
- Skip link to `#main` (physical `left: 50%` centring — the inline version created RTL
  horizontal overflow).
- Section label is a visually hidden `h2`; the three cards are `h3` under it.
- Colour never carries meaning alone: the state is written as text, not just a dot.
- `prefers-contrast: more` brightens muted text and lines.
- axe-core (WCAG 2.0/2.1 A/AA + best practice) → **0 violations** at 1440×900 and 390×844.

## Do / Don't

- Do keep one visual idea. Adding a second accent colour, an illustration or a gradient
  button will collapse the restraint that makes this look intentional.
- Don't add a countdown, a newsletter box or social icons "because landing pages have
  them" — the owner explicitly chose against them.
- Don't introduce a UI framework for a 1-page site.
- Don't rasterise the wordmark or verse into images; they are the crawlable content.
- Don't animate `width`/`height`/`top`/`left`; transforms only.
