// The card renderer — R10, client/DESIGN.md § Share card contract.
//
// 1080×1920, offscreen: the canvas is created, painted and thrown away, and the
// page's heartbeat is a PNG blob. Nothing here touches the document's markup,
// so R13 holds without a `style` attribute anywhere — the only write to the DOM
// is the temporary <a> the download uses, and it carries attributes, not styles.
//
// Order matters and is the whole "no fallback-font card" rule: every face the
// manifest names is awaited through `document.fonts.load(...)` for that slot's
// own text *before* the first glyph is measured or drawn, and a face that does
// not arrive is a `CardError`, not Tahoma. Wrapping then measures with the real
// loaded face, which is why the rects the renderer reports are the rects the
// pixels occupy.
//
// Layout is entirely the manifest's: the ground (a token or a supplied image),
// one `field` fraction rect that every block must stay inside, and five slot
// boxes with a font, a size, a line height and a token colour. The code below
// knows slot *names* (the card's own content roles), never a template id.
//
// Safety net for records the manifest did not anticipate: a block whose wrapped
// lines overrun its box is re-wrapped at a smaller size (2 px steps, floor
// 20 px) until it fits; a block with `maxLines` is clipped with one ellipsis
// instead. Either way no line can leave the field.

import type { DrawResponse } from '../corpus/types';
import {
  SLOT_ORDER,
  resolveTemplateAsset,
  type FontSpec,
  type ShareTemplate,
  type SlotName,
  type SlotSpec,
} from './templates';
import { cardText } from './text';
import { cardLines } from './wrap';

export interface CardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One drawn line, in card pixels — what the e2e checks against the field. */
export interface TextRect extends CardRect {
  slot: SlotName;
  text: string;
}

export interface CardImage {
  blob: Blob;
  templateId: string;
  /** `fal-hafez-<number>.png`, Latin digits: a file name is not UI copy. */
  fileName: string;
  width: number;
  height: number;
  /** The manifest's field, in card pixels. */
  field: CardRect;
  /** Every line the card painted, with its measured box. */
  rects: TextRect[];
  /** The faces actually awaited, e.g. `Vazirmatn 300`. */
  fonts: string[];
  /** The size each block ended up at (shrink-to-fit may lower it). */
  sizes: Record<SlotName, number>;
}

export type CardErrorCode = 'template' | 'font' | 'ground' | 'canvas';

export class CardError extends Error {
  readonly code: CardErrorCode;

  constructor(code: CardErrorCode, detail: string) {
    super(detail);
    this.name = 'CardError';
    this.code = code;
  }
}

/** Floor for shrink-to-fit: below this a card is unreadable, so a record that
 *  cannot fit is a render failure instead of a broken card. */
const MIN_SIZE = 20;

function tokenValue(token: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (value === '') {
    throw new CardError('template', `the token ${token} is not defined`);
  }
  return value;
}

function shorthand(font: FontSpec, size: number): string {
  return `${font.weight} ${size}px "${font.family}"`;
}

/**
 * Await every face the card will use, with the text that face must shape.
 * `load()` resolves with the faces it matched; an empty list or a failing
 * `check()` means the CSS face is missing and the card would be drawn in a
 * fallback — a hard error by design.
 */
async function loadFonts(
  template: ShareTemplate,
  texts: Record<SlotName, string>,
  sizes: Record<SlotName, number>,
): Promise<string[]> {
  const needed = new Map<string, { font: FontSpec; size: number; text: string }>();

  for (const name of SLOT_ORDER) {
    const slot = template.slots[name];
    const font = template.fonts[slot.font];
    if (!font) throw new CardError('template', `slot ${name} names an undeclared font`);
    const entry = needed.get(slot.font) ?? { font, size: sizes[name], text: '' };
    entry.text = `${entry.text} ${texts[name]}`;
    needed.set(slot.font, entry);
  }

  const fonts = document.fonts;
  if (!fonts || typeof fonts.load !== 'function') {
    throw new CardError('font', 'the document exposes no font set');
  }

  const ready: string[] = [];
  for (const { font, size, text } of needed.values()) {
    const face = shorthand(font, size);
    const loaded = await fonts.load(face, text);
    if (loaded.length === 0 || !fonts.check(face, text)) {
      throw new CardError('font', `the face ${font.family} ${font.weight} did not load`);
    }
    ready.push(`${font.family} ${font.weight}`);
  }
  return ready;
}

/** Paint the manifest's ground across the whole card. */
async function paintGround(
  context: CanvasRenderingContext2D,
  template: ShareTemplate,
  base: string,
): Promise<void> {
  const [width, height] = template.size;
  const ground = template.ground;

  if (ground.kind === 'token') {
    context.fillStyle = tokenValue(ground.token);
    context.fillRect(0, 0, width, height);
    return;
  }

  const image = new Image();
  image.decoding = 'async';
  image.src = resolveTemplateAsset(base, ground.image, document.baseURI);
  try {
    await image.decode();
  } catch {
    throw new CardError('ground', `the ground image ${ground.image} did not decode`);
  }
  if (image.naturalWidth === 0 || image.naturalHeight === 0) {
    throw new CardError('ground', `the ground image ${ground.image} has no pixels`);
  }

  // Cover: the supplied assets are 9:16 already, so this scales without a crop;
  // a non-9:16 ground is centred rather than stretched.
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

interface LaidOutSlot {
  lines: string[];
  size: number;
  lineHeight: number;
}

/**
 * Fit one block: wrap at the declared size, and — if a line is wider than the
 * box or the block is taller — retry smaller until it fits or hits the floor.
 * `maxLines` then clips, because a card cannot scroll.
 */
function layoutSlot(
  slot: SlotSpec,
  text: string,
  context: CanvasRenderingContext2D,
  font: FontSpec,
  width: number,
  height: number,
): LaidOutSlot {
  const boxWidth = slot.box[2] * width;
  const boxHeight = slot.box[3] * height;

  for (let size = slot.size; size >= MIN_SIZE; size -= 2) {
    const measure = (line: string) => {
      context.font = shorthand(font, size);
      return context.measureText(line).width;
    };
    const lines = cardLines(text, measure, boxWidth, slot.maxLines);
    const lineHeight = size * slot.lineHeight;
    const fitsHeight = lines.length * lineHeight <= boxHeight + 0.5;
    const fitsWidth = lines.every((line) => measure(line) <= boxWidth + 0.5);
    if (fitsHeight && fitsWidth) return { lines, size, lineHeight };
  }

  throw new CardError('template', 'a slot cannot fit its own box');
}

/** The record as card copy — see text.ts for the sentence and digit rules. */
function cardStrings(record: DrawResponse, template: ShareTemplate): Record<SlotName, string> {
  return cardText(record, { wordmark: template.wordmark, domain: template.domain });
}

/**
 * Render one card. Throws `CardError` rather than returning a card painted with
 * the wrong ground or a fallback face.
 */
export async function renderCard(
  record: DrawResponse,
  template: ShareTemplate,
  options: { base: string },
): Promise<CardImage> {
  const [width, height] = template.size;
  const texts = cardStrings(record, template);
  const sizes = Object.fromEntries(
    SLOT_ORDER.map((name) => [name, template.slots[name].size]),
  ) as Record<SlotName, number>;

  // Faces first: nothing is measured or painted before they resolve (R10).
  const fonts = await loadFonts(template, texts, sizes);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new CardError('canvas', 'the canvas has no 2d context');

  await paintGround(context, template, options.base);

  context.save();
  context.direction = 'rtl';
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  const rects: TextRect[] = [];
  const finalSizes = { ...sizes };

  for (const name of SLOT_ORDER) {
    const slot = template.slots[name];
    const font = template.fonts[slot.font];
    if (!font) throw new CardError('template', `slot ${name} names an undeclared font`);

    const laid = layoutSlot(slot, texts[name], context, font, width, height);
    finalSizes[name] = laid.size;

    const boxX = slot.box[0] * width;
    const boxY = slot.box[1] * height;
    const boxWidth = slot.box[2] * width;
    const centre = boxX + boxWidth / 2;

    context.font = shorthand(font, laid.size);
    context.fillStyle = tokenValue(slot.color);

    laid.lines.forEach((line, index) => {
      const top = boxY + index * laid.lineHeight;
      context.fillText(line, centre, top + laid.lineHeight / 2);
      rects.push({
        slot: name,
        text: line,
        x: centre - context.measureText(line).width / 2,
        y: top,
        width: context.measureText(line).width,
        height: laid.lineHeight,
      });
    });
  }
  context.restore();

  const blob = await toBlob(canvas);
  const field = template.field;

  return {
    blob,
    templateId: template.id,
    fileName: `fal-hafez-${record.ghazal.number}.png`,
    width,
    height,
    field: {
      x: field[0] * width,
      y: field[1] * height,
      width: (field[2] - field[0]) * width,
      height: (field[3] - field[1]) * height,
    },
    rects,
    fonts,
    sizes: finalSizes,
  };
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new CardError('canvas', 'the canvas produced no PNG'));
    }, 'image/png');
  });
}

/**
 * Save the rendered card: object URL + a temporary `<a download>`, revoked
 * after the download has been handed to the browser. No storage, no new tab,
 * no URL change (R7).
 */
export function downloadCard(card: CardImage): void {
  const url = URL.createObjectURL(card.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = card.fileName;
  anchor.rel = 'noopener';
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // The click has started the download; the blob stays valid long enough for
  // the browser to read it before the URL is released.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_500);
}
