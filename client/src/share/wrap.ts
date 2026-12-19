// RTL word wrapping for the card — R10, client/DESIGN.md § Share card contract.
//
// Two rules, both structural rather than typographic guesses:
//
// 1. **A word is never broken.** The splitter is `/\s+/`, and ZWNJ (U+200C) is
//    not whitespace, so a join like «می‌شود» stays one token: the card never
//    tears a ZWNJ cluster across lines. There is no hyphenation and no
//    character-level fallback — a single word wider than the field keeps its
//    own line (the renderer then shrinks the block until it fits, rather than
//    cutting a letter).
// 2. **A paragraph is a hard break.** The matla arrives as
//    `hemistich one\nhemistich two`, so the two lines of the first couplet are
//    always stacked and never re-flowed into each other.
//
// Measurement is injected (`measure(text) => px`) so the same wrapper serves
// the canvas (`ctx.measureText`) and the unit suite (a deterministic stub):
// canvas measurement is what makes the result honest for the loaded face, and
// the stub is what makes it testable without a browser.

export type Measure = (text: string) => number;

/** Whitespace only — deliberately not `\s` on ZWNJ, which is U+200C. */
const WORD_BREAK = /\s+/;

/**
 * Wrap `text` to `maxWidth`. Paragraphs (split on `\n`) break first, then each
 * paragraph wraps by word. A word that alone exceeds the width is kept whole.
 */
export function wrapText(text: string, measure: Measure, maxWidth: number): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(WORD_BREAK).filter((word) => word.length > 0);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let line = '';
    for (const word of words) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (line !== '' && measure(candidate) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }

  return lines;
}

/**
 * Clip a line to the width with the one ellipsis the product allows. Whole
 * words only, same rule as the wrapper: drop words from the end until the
 * ellipsis fits. An unbreakable first word still gets `…` on its own.
 */
export function ellipsize(line: string, measure: Measure, maxWidth: number): string {
  const withMark = `${line}…`;
  if (measure(withMark) <= maxWidth) return withMark;

  const words = line.split(WORD_BREAK).filter((word) => word.length > 0);
  while (words.length > 0) {
    words.pop();
    const candidate = words.length === 0 ? '…' : `${words.join(' ')}…`;
    if (words.length === 0 || measure(candidate) <= maxWidth) return candidate;
  }
  return '…';
}

/**
 * The block's final lines: wrap, then — only when the slot declares
 * `maxLines` — clip to that count with an ellipsis on the last line. A card
 * cannot scroll, so this is where the product's single truncation lives; the
 * matla declares no `maxLines` and is never truncated.
 */
export function cardLines(
  text: string,
  measure: Measure,
  maxWidth: number,
  maxLines?: number,
): string[] {
  const lines = wrapText(text, measure, maxWidth);
  if (maxLines === undefined || lines.length <= maxLines) return lines;

  const kept = lines.slice(0, maxLines);
  kept[kept.length - 1] = ellipsize(kept[kept.length - 1], measure, maxWidth);
  return kept;
}
