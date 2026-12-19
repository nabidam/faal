// Content-aware single-image layout engine for the Hafez Fortune Social
// Sharing Studio.
//
// Design rules:
// - Always exports EXACTLY ONE 1080×1920 image (`buildSlidePlans` returns length 1)
//   for every template, every content mode, and every poem length.
// - No footer branding or domain text.
// - Classic Ganjoor 2-column layout for couplets: two equal-width RTL columns
//   symmetric around the card's horizontal center, both right-aligned (start-
//   aligned in Persian), separated by a crisp centered fleuron mark on every row.
// - Expands vertical rhythm gracefully inside the template's safe `field` so
//   there are no awkward empty gaps above or below the composition.
// - Never drops a verse, breaks a ZWNJ word cluster, or shortens interpretation.

import type { Couplet, DrawResponse } from '../corpus/types';
import {
  resolveStudio,
  type DividerStyle,
  type FontSpec,
  type ShareMode,
  type ShareTemplate,
  type SlotName,
} from './templates';
import { faDigits } from './text';
import { wrapText } from './wrap';

export type FontMeasure = (text: string, fontKey: string, size: number) => number;

export interface SlideTextLine {
  slot: SlotName;
  text: string;
  fontKey: string;
  font: FontSpec;
  size: number;
  lineHeight: number;
  /** Token name from `tokens.css` (e.g. `--ink-brown`). */
  color: string;
  /** X coordinate of text anchor. */
  x: number;
  /** Vertical center of the line box. */
  y: number;
  align: 'center' | 'right' | 'left';
  /** Measured width (in card px). */
  width: number;
}

export interface SlideDivider {
  style: DividerStyle;
  x: number;
  y: number;
  width: number;
  ruleColor: string;
  accentColor: string;
}

/** Centered ornamental fleuron separating the two hemistichs of a couplet (Ganjoor style). */
export interface CoupletMark {
  x: number;
  y: number;
  size: number;
  color: string;
}

export interface SlidePlan {
  index: number;
  count: number;
  mode: ShareMode;
  width: number;
  height: number;
  field: { x: number; y: number; width: number; height: number };
  /** All text lines to paint, strictly inside `field`. */
  lines: SlideTextLine[];
  /** Optional decorative separators matched to the template's identity. */
  dividers: SlideDivider[];
  /** Centered Ganjoor fleuron marks between hemistich pairs. */
  coupletMarks: CoupletMark[];
  /** The poem font size chosen (0 if no couplets). */
  poemSize: number;
  /** The interpretation font size chosen (0 if no interpretation). */
  faalSize: number;
  /** Couplet setting chosen. */
  poemLayout: 'paired' | 'stacked' | 'none';
  /** Couplet indices from `record.ghazal.couplets` included on this image. */
  coupletIndices: number[];
  /** Whether the full interpretation text is painted. */
  hasFaal: boolean;
}

interface MeasuredGanjoor {
  layout: 'paired';
  size: number;
  lineHeight: number;
  coupletGap: number;
  gutter: number;
  colWidth: number;
  height: number;
  firstWidths: number[];
  secondWidths: number[];
}

interface MeasuredStacked {
  layout: 'stacked';
  size: number;
  lineHeight: number;
  coupletGap: number;
  height: number;
  items: {
    first: string[];
    second: string[];
    firstWidths: number[];
    secondWidths: number[];
  }[];
}

type MeasuredPoem = MeasuredGanjoor | MeasuredStacked;

interface MeasuredProse {
  size: number;
  lineHeight: number;
  lines: string[];
  widths: number[];
  height: number;
}

/**
 * Measure a classic Ganjoor 2-column grid at `size`. Both columns share the
 * same width (`max` across every hemistich), so the entire block is perfectly
 * centered and the central fleuron sits on one exact vertical axis.
 */
function measureGanjoor(
  couplets: Couplet[],
  size: number,
  fontKey: string,
  font: FontSpec,
  maxWidth: number,
  measure: FontMeasure,
  baseGapRatio = 0.56,
): MeasuredGanjoor | null {
  const isCalligraphic = font.family.toLowerCase().includes('mirza');
  const lineHeight = size * (isCalligraphic ? 1.52 : 1.62);
  const coupletGap = size * baseGapRatio;
  const gutter = Math.max(26, Math.round(size * 1.35));
  const m = (t: string) => measure(t, fontKey, size);

  const firstWidths: number[] = [];
  const secondWidths: number[] = [];
  let maxFirst = 0;
  let maxSecond = 0;

  for (const couplet of couplets) {
    const w1 = m(couplet.first);
    const w2 = m(couplet.second);
    firstWidths.push(w1);
    secondWidths.push(w2);
    if (w1 > maxFirst) maxFirst = w1;
    if (w2 > maxSecond) maxSecond = w2;
  }

  if (maxFirst + maxSecond + gutter > maxWidth + 0.5) return null;

  const height = couplets.length * lineHeight + Math.max(0, couplets.length - 1) * coupletGap;
  return {
    layout: 'paired',
    size,
    lineHeight,
    coupletGap,
    gutter,
    colWidth: Math.max(maxFirst, maxSecond),
    height,
    firstWidths,
    secondWidths,
  };
}

/** Last-resort wrapped stacked layout only if a hemistich cannot fit 2 columns even at floor size. */
function measureStacked(
  couplets: Couplet[],
  size: number,
  fontKey: string,
  font: FontSpec,
  maxWidth: number,
  measure: FontMeasure,
): MeasuredStacked {
  const isCalligraphic = font.family.toLowerCase().includes('mirza');
  const lineHeight = size * (isCalligraphic ? 1.46 : 1.54);
  const coupletGap = size * 0.45;
  const m = (t: string) => measure(t, fontKey, size);
  const items: MeasuredStacked['items'] = [];
  let height = 0;

  for (let i = 0; i < couplets.length; i += 1) {
    const couplet = couplets[i];
    const first = wrapText(couplet.first, m, maxWidth);
    const second = wrapText(couplet.second, m, maxWidth);
    items.push({
      first,
      second,
      firstWidths: first.map(m),
      secondWidths: second.map(m),
    });
    height += (first.length + second.length) * lineHeight;
    if (i < couplets.length - 1) height += coupletGap;
  }

  return {
    layout: 'stacked',
    size,
    lineHeight,
    coupletGap,
    height,
    items,
  };
}

function fitPoemGanjoor(
  couplets: Couplet[],
  maxWidth: number,
  maxHeight: number,
  minSize: number,
  maxSize: number,
  fontKey: string,
  font: FontSpec,
  measure: FontMeasure,
): MeasuredPoem {
  const minGapRatio = couplets.length > 16 ? 0.2 : couplets.length > 11 ? 0.34 : 0.46;

  // Primary: classic Ganjoor 2-column centered layout.
  for (let size = maxSize; size >= minSize; size -= 1) {
    const candidate = measureGanjoor(
      couplets,
      size,
      fontKey,
      font,
      maxWidth,
      measure,
      minGapRatio,
    );
    if (candidate && candidate.height <= maxHeight + 0.5) return candidate;
  }

  // Emergency fallback: shrink further in Ganjoor before ever wrapping.
  for (let size = minSize - 1; size >= 12; size -= 1) {
    const candidate = measureGanjoor(couplets, size, fontKey, font, maxWidth, measure, 0.14);
    if (candidate && candidate.height <= maxHeight + 0.5) return candidate;
  }

  // Final fallback: stacked wrapped lines so zero text is ever dropped or clipped.
  for (let size = Math.min(34, maxSize); size >= 12; size -= 1) {
    const candidate = measureStacked(couplets, size, fontKey, font, maxWidth, measure);
    if (candidate.height <= maxHeight + 0.5) return candidate;
  }
  return measureStacked(couplets, 12, fontKey, font, maxWidth, measure);
}

function fitProse(
  text: string,
  maxWidth: number,
  maxHeight: number,
  minSize: number,
  maxSize: number,
  lineHeightRatio: number,
  fontKey: string,
  measure: FontMeasure,
): MeasuredProse | null {
  const cleaned = text.trim();
  if (!cleaned) return null;

  for (let size = maxSize; size >= minSize; size -= 1) {
    const m = (t: string) => measure(t, fontKey, size);
    let lines = wrapText(cleaned, m, maxWidth);
    const lineHeight = size * lineHeightRatio;
    const height = lines.length * lineHeight;
    const widths = lines.map(m);
    if (height <= maxHeight + 0.5 && widths.every((w) => w <= maxWidth + 0.5)) {
      // Avoid a lone single-word orphan line when a subtle rebalance keeps the same line count.
      if (lines.length >= 2 && lines[lines.length - 1].trim().split(/\s+/).length === 1) {
        for (const factor of [0.94, 0.9, 0.86, 0.82]) {
          const balanced = wrapText(cleaned, m, maxWidth * factor);
          if (
            balanced.length === lines.length &&
            balanced[balanced.length - 1].trim().split(/\s+/).length >= 2
          ) {
            lines = balanced;
            return {
              size,
              lineHeight,
              lines,
              widths: lines.map(m),
              height: lines.length * lineHeight,
            };
          }
        }
      }
      return { size, lineHeight, lines, widths, height };
    }
  }
  return null;
}

/**
 * Compute the single-image layout plan for a record, template, and content mode.
 * Always returns an array of length 1.
 */
export function buildSlidePlans(
  record: DrawResponse,
  template: ShareTemplate,
  mode: ShareMode,
  measure: FontMeasure,
): SlidePlan[] {
  const [width, height] = template.size;
  const studio = resolveStudio(template);
  const poemFont = template.fonts[studio.poemFont] ?? template.fonts[template.slots.matla.font];
  const faalFont = template.fonts[studio.faalFont] ?? template.fonts[template.slots.faal.font];
  const headingFont =
    template.fonts[studio.headingFont] ?? template.fonts[template.slots.number.font];

  const isCalligraphic = poemFont.family.toLowerCase().includes('mirza');
  const poemMax = isCalligraphic ? 44 : 36;
  const poemMin = isCalligraphic ? 20 : 18;
  const faalMax = 32;
  const faalMin = 18;
  const faalOnlyMax = 44;
  const faalOnlyMin = 22;

  const fx0 = template.field[0] * width;
  const fy0 = template.field[1] * height;
  const fx1 = template.field[2] * width;
  const fy1 = template.field[3] * height;
  const fieldW = fx1 - fx0;
  const fieldH = fy1 - fy0;
  const centreX = fx0 + fieldW / 2;

  // Inner horizontal cushion so decorative kerning or flourishes never kiss the frame.
  const sidePad = Math.max(14, Math.round(fieldW * 0.02));
  const contentWidth = fieldW - sidePad * 2;

  // Header at top of the expanded field (no footer reserved!).
  const headingSize = mode === 'faal' ? 38 : 34;
  const headingLineH = headingSize * 1.25;
  const subHeadingSize = 24;
  const subHeadingLineH = subHeadingSize * 1.25;
  const headerTopY = fy0 + 8;

  const mainTitle = mode === 'faal' ? 'تعبیر فال حافظ' : `غزل شمارهٔ ${faDigits(record.ghazal.number)}`;
  const subTitle =
    mode === 'faal'
      ? `غزل شمارهٔ ${faDigits(record.ghazal.number)}`
      : mode === 'poetry' && record.ghazal.title
        ? record.ghazal.title
        : '';

  const headerBottom = headerTopY + headingLineH + (subTitle ? 6 + subHeadingLineH : 0);
  const contentTop = headerBottom + 30;
  const contentBottom = fy1 - 12;
  const contentHeight = Math.max(200, contentBottom - contentTop);

  const couplets = record.ghazal.couplets;
  const fullFaal = record.faal.text.trim();

  let poem: MeasuredPoem | null = null;
  let faal: MeasuredProse | null = null;
  let dividerHeight = 0;

  if (mode === 'poetry') {
    const fitted = fitPoemGanjoor(
      couplets,
      contentWidth,
      contentHeight,
      poemMin,
      poemMax,
      studio.poemFont,
      poemFont,
      measure,
    );
    // Stretch couplet gaps gracefully to fill the full vertical canvas (no top/bottom voids).
    if (couplets.length > 1 && fitted.height < contentHeight) {
      const spare = contentHeight - fitted.height;
      const maxExtraPerGap = fitted.size * 3.0;
      const extraPerGap = Math.min(maxExtraPerGap, spare / (couplets.length - 1));
      fitted.coupletGap += extraPerGap;
      fitted.height += extraPerGap * (couplets.length - 1);
    }
    poem = fitted;
  } else if (mode === 'faal') {
    dividerHeight = 84; // Top and bottom ornamental rules around the interpretation.
    const faalSpace = Math.max(160, contentHeight - dividerHeight);
    faal =
      fitProse(
        fullFaal,
        Math.round(contentWidth * 0.9),
        faalSpace,
        faalOnlyMin,
        faalOnlyMax,
        2.08,
        studio.faalFont,
        measure,
      ) ??
      fitProse(
        fullFaal,
        Math.round(contentWidth * 0.94),
        faalSpace,
        14,
        faalOnlyMin,
        1.8,
        studio.faalFont,
        measure,
      );
    // If still slightly shorter than the tall frame, gently breathe the line-height.
    if (faal && faal.lines.length > 1 && faal.height < faalSpace * 0.72) {
      const targetH = Math.min(faalSpace * 0.8, faal.height * 1.24);
      faal.lineHeight = targetH / faal.lines.length;
      faal.height = targetH;
    }
  } else {
    // Mode B — Poetry + Interpretation on ONE full balanced image.
    dividerHeight = 68;
    const minPoemBoth = couplets.length > 16 ? 15 : poemMin;
    const maxPoemBoth = Math.min(poemMax, isCalligraphic ? 42 : 34);
    const proseWidth = Math.round(contentWidth * 0.94);

    // Pick the largest poem size where the full interpretation also fits comfortably.
    let bestCombo: { poem: MeasuredPoem; faal: MeasuredProse } | null = null;
    for (let pSize = maxPoemBoth; pSize >= minPoemBoth; pSize -= 1) {
      const pGap = couplets.length > 16 ? 0.16 : couplets.length > 11 ? 0.3 : 0.42;
      const pCand = measureGanjoor(
        couplets,
        pSize,
        studio.poemFont,
        poemFont,
        contentWidth,
        measure,
        pGap,
      );
      if (!pCand) continue;
      const remaining = contentHeight - pCand.height - dividerHeight;
      if (remaining < 110) continue;

      const fMax = Math.min(faalMax, Math.max(faalMin, Math.round(pSize * 0.84)));
      const fMin = Math.max(15, Math.min(faalMin, fMax));
      const fCand = fitProse(
        fullFaal,
        proseWidth,
        remaining,
        fMin,
        fMax,
        1.86,
        studio.faalFont,
        measure,
      );
      if (fCand) {
        bestCombo = { poem: pCand, faal: fCand };
        break;
      }
    }

    if (bestCombo) {
      poem = bestCombo.poem;
      faal = bestCombo.faal;
    } else {
      // Fallback for extreme stress records (e.g. 25 couplets + interpretation):
      // Reserve ~24% of height for interpretation and fit all couplets above it.
      const faalBudget = Math.max(160, Math.round(contentHeight * 0.24));
      const poemBudget = Math.max(200, contentHeight - faalBudget - dividerHeight);
      poem = fitPoemGanjoor(
        couplets,
        contentWidth,
        poemBudget,
        12,
        poemMax,
        studio.poemFont,
        poemFont,
        measure,
      );
      const remaining = Math.max(120, contentHeight - poem.height - dividerHeight);
      const fallbackFaalMax = Math.min(faalMax, Math.max(13, poem.size));
      faal = fitProse(
        fullFaal,
        proseWidth,
        remaining,
        13,
        fallbackFaalMax,
        1.7,
        studio.faalFont,
        measure,
      );
    }

    // Stretch vertical breathing room harmoniously to fill the tall frame top-to-bottom.
    if (poem && faal) {
      const used = poem.height + dividerHeight + faal.height;
      const spare = Math.max(0, contentHeight - used);
      if (spare > 20) {
        // Put ~62% into couplet rhythm, ~18% into divider breathing space, ~20% into prose leading.
        if (couplets.length > 1) {
          const maxExtraGap = poem.size * 1.45;
          const extraGap = Math.min(maxExtraGap, (spare * 0.62) / (couplets.length - 1));
          poem.coupletGap += extraGap;
          poem.height += extraGap * (couplets.length - 1);
        }
        const remAfterPoem = Math.max(0, contentHeight - (poem.height + dividerHeight + faal.height));
        const extraDiv = Math.min(72, remAfterPoem * 0.5);
        dividerHeight += extraDiv;
        const remAfterDiv = Math.max(0, contentHeight - (poem.height + dividerHeight + faal.height));
        if (faal.lines.length > 1) {
          const extraLine = Math.min(faal.size * 0.45, remAfterDiv / faal.lines.length);
          faal.lineHeight += extraLine;
          faal.height += extraLine * faal.lines.length;
        }
      }
    }
  }

  // Build exact pixel coordinates.
  const lines: SlideTextLine[] = [];
  const dividers: SlideDivider[] = [];
  const coupletMarks: CoupletMark[] = [];

  const pushLine = (
    slot: SlotName,
    text: string,
    fontKey: string,
    font: FontSpec,
    size: number,
    lineHeight: number,
    color: string,
    x: number,
    centerY: number,
    align: 'center' | 'right' | 'left' = 'center',
    measuredWidth?: number,
  ) => {
    const w = measuredWidth ?? measure(text, fontKey, size);
    lines.push({ slot, text, fontKey, font, size, lineHeight, color, x, y: centerY, align, width: w });
  };

  // Header near top of the expanded field.
  pushLine(
    'number',
    mainTitle,
    studio.headingFont,
    headingFont,
    headingSize,
    headingLineH,
    studio.palette.accent,
    centreX,
    headerTopY + headingLineH / 2,
    'center',
  );
  if (subTitle) {
    pushLine(
      'number',
      subTitle,
      studio.faalFont,
      faalFont,
      subHeadingSize,
      subHeadingLineH,
      studio.palette.soft,
      centreX,
      headerTopY + headingLineH + 6 + subHeadingLineH / 2,
      'center',
    );
  }

  const totalBodyH = (poem?.height ?? 0) + (faal ? dividerHeight : 0) + (faal?.height ?? 0);
  let cursorY = contentTop + Math.max(0, (contentHeight - totalBodyH) / 2);

  // Top ornamental rule for Interpretation-only mode.
  if (!poem && faal) {
    dividers.push({
      style: studio.divider,
      x: centreX,
      y: cursorY + 18,
      width: Math.min(300, contentWidth * 0.44),
      ruleColor: studio.palette.rule,
      accentColor: studio.palette.accent,
    });
    cursorY += 42;
  }

  // Poetry block (classic Ganjoor 2-column centered grid).
  if (poem) {
    if (poem.layout === 'paired') {
      const { size, lineHeight, coupletGap, gutter, firstWidths, secondWidths } = poem;
      const maxFirst = Math.max(0, ...firstWidths);
      const maxSecond = Math.max(0, ...secondWidths);
      const totalW = maxFirst + gutter + maxSecond;
      // Keep the entire 2-column Ganjoor block centered horizontally on `centreX`,
      // with the fleuron axis sitting cleanly between the two columns.
      const blockLeft = centreX - totalW / 2;
      const leftColStart = blockLeft + maxSecond;
      const markX = leftColStart + gutter / 2;
      const rightEdge = markX + gutter / 2 + maxFirst;

      for (let i = 0; i < couplets.length; i += 1) {
        const couplet = couplets[i];
        const cy = cursorY + lineHeight / 2;

        pushLine(
          'matla',
          couplet.first,
          studio.poemFont,
          poemFont,
          size,
          lineHeight,
          studio.palette.text,
          rightEdge,
          cy,
          'right',
          firstWidths[i],
        );

        coupletMarks.push({
          x: markX,
          y: cy,
          size: Math.max(4, Math.min(7.5, size * 0.19)),
          color: studio.palette.accent,
        });

        pushLine(
          'matla',
          couplet.second,
          studio.poemFont,
          poemFont,
          size,
          lineHeight,
          studio.palette.text,
          leftColStart,
          cy,
          'right',
          secondWidths[i],
        );

        cursorY += lineHeight;
        if (i < couplets.length - 1) cursorY += coupletGap;
      }
    } else {
      const { size, lineHeight, coupletGap, items } = poem;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        for (let j = 0; j < item.first.length; j += 1) {
          pushLine(
            'matla',
            item.first[j],
            studio.poemFont,
            poemFont,
            size,
            lineHeight,
            studio.palette.text,
            centreX,
            cursorY + lineHeight / 2,
            'center',
            item.firstWidths[j],
          );
          cursorY += lineHeight;
        }
        for (let j = 0; j < item.second.length; j += 1) {
          pushLine(
            'matla',
            item.second[j],
            studio.poemFont,
            poemFont,
            size,
            lineHeight,
            studio.palette.text,
            centreX,
            cursorY + lineHeight / 2,
            'center',
            item.secondWidths[j],
          );
          cursorY += lineHeight;
        }
        if (i < items.length - 1) cursorY += coupletGap;
      }
    }
  }

  // Divider between poetry and interpretation.
  if (poem && faal) {
    dividers.push({
      style: studio.divider,
      x: centreX,
      y: cursorY + dividerHeight / 2,
      width: Math.min(380, contentWidth * 0.56),
      ruleColor: studio.palette.rule,
      accentColor: studio.palette.accent,
    });
    cursorY += dividerHeight;
  }

  // Interpretation block.
  if (faal) {
    for (let i = 0; i < faal.lines.length; i += 1) {
      const textColor = poem ? studio.palette.soft : studio.palette.text;
      pushLine(
        'faal',
        faal.lines[i],
        studio.faalFont,
        faalFont,
        faal.size,
        faal.lineHeight,
        textColor,
        centreX,
        cursorY + faal.lineHeight / 2,
        'center',
        faal.widths[i],
      );
      cursorY += faal.lineHeight;
    }
  }

  // Bottom ornamental rule for Interpretation-only mode.
  if (!poem && faal) {
    dividers.push({
      style: studio.divider,
      x: centreX,
      y: cursorY + 24,
      width: Math.min(300, contentWidth * 0.44),
      ruleColor: studio.palette.rule,
      accentColor: studio.palette.accent,
    });
  }

  return [
    {
      index: 0,
      count: 1,
      mode,
      width,
      height,
      field: { x: fx0, y: fy0, width: fieldW, height: fieldH },
      lines,
      dividers,
      coupletMarks,
      poemSize: poem?.size ?? 0,
      faalSize: faal?.size ?? 0,
      poemLayout: poem?.layout ?? 'none',
      coupletIndices: mode === 'faal' ? [] : couplets.map((_, i) => i),
      hasFaal: faal !== null,
    },
  ];
}
