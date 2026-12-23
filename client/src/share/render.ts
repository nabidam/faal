// The card & Story slide renderer — R10, client/DESIGN.md § Share card contract.
//
// 1080×1920, offscreen: the canvas is created, painted and thrown away, and the
// output is a crisp PNG blob matching the live preview byte for byte. Nothing
// here touches the document's markup with inline styles, so the production CSP
// (`style-src 'self'`) holds completely.
//
// All dynamic fitting, couplet pairing/stacking, and multi-slide pagination live
// in `./layout.ts`. This module owns:
// - strict font loading via `document.fonts.load(...)` (never silent Tahoma)
// - cached ground image decoding (instant template/mode/slide switching)
// - bespoke procedural divider ornaments matching each template's identity
// - PNG export, download, and native Web Share API helpers

import type { DrawResponse } from '../corpus/types';
import {
  buildSlidePlans,
  type CoupletMark,
  type SlideDivider,
  type SlidePlan,
} from './layout';
import {
  resolveStudio,
  resolveTemplateAsset,
  type FontSpec,
  type ShareMode,
  type ShareTemplate,
  type SlotName,
} from './templates';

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
  mode: ShareMode;
  slideIndex: number;
  slideCount: number;
  /** `fal-hafez-<number>.png`, or `fal-hafez-<number>-<slide>.png` when multi-slide. */
  fileName: string;
  width: number;
  height: number;
  /** The manifest's field, in card pixels. */
  field: CardRect;
  /** Every line the slide painted, with its measured box. */
  rects: TextRect[];
  /** The faces actually awaited, e.g. `Mirza 400`, `Vazirmatn 300`. */
  fonts: string[];
  /** Summary sizes recorded per slot. */
  sizes: Record<SlotName, number>;
}

export interface RenderOptions {
  base: string;
  mode?: ShareMode;
  slideIndex?: number;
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

const groundCache = new Map<string, Promise<HTMLImageElement>>();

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
 * Await every face the studio composition may use, with the characters it will
 * shape. An empty list or failing `check()` is a hard `CardError`, never a
 * silent fallback face.
 */
async function loadStudioFonts(
  template: ShareTemplate,
  record: DrawResponse,
  mode: ShareMode,
): Promise<string[]> {
  const studio = resolveStudio(template);
  const poemSample =
    mode === 'faal'
      ? ''
      : record.ghazal.couplets
          .map((c) => `${c.first} ${c.second}`)
          .join(' ');
  const faalSample = mode === 'poetry' ? '' : record.faal.text;
  const headingSample = `غزل شمارهٔ ۰۱۲۳۴۵۶۷۸۹ تعبیر فال حافظ ${record.ghazal.title ?? ''} · /`;

  const needed = new Map<string, { font: FontSpec; size: number; text: string }>();
  const add = (fontKey: string, size: number, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const font = template.fonts[fontKey];
    if (!font) throw new CardError('template', `undeclared font ${fontKey}`);
    const entry = needed.get(fontKey) ?? { font, size, text: '' };
    entry.text = `${entry.text} ${trimmed}`;
    needed.set(fontKey, entry);
  };

  add(studio.headingFont, 34, headingSample);
  add(studio.faalFont, 28, `${faalSample} ${headingSample}`);
  if (poemSample) add(studio.poemFont, 36, poemSample);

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

function loadGroundImage(src: string): Promise<HTMLImageElement> {
  const existing = groundCache.get(src);
  if (existing) return existing;

  const promise = (async () => {
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
    try {
      await image.decode();
    } catch {
      groundCache.delete(src);
      throw new CardError('ground', `the ground image ${src} did not decode`);
    }
    if (image.naturalWidth === 0 || image.naturalHeight === 0) {
      groundCache.delete(src);
      throw new CardError('ground', `the ground image ${src} has no pixels`);
    }
    return image;
  })();

  groundCache.set(src, promise);
  return promise;
}

async function resolveGround(
  template: ShareTemplate,
  base: string,
): Promise<{ kind: 'token'; color: string } | { kind: 'image'; image: HTMLImageElement }> {
  const ground = template.ground;
  if (ground.kind === 'token') {
    return { kind: 'token', color: tokenValue(ground.token) };
  }
  const src = resolveTemplateAsset(base, ground.image, document.baseURI);
  return { kind: 'image', image: await loadGroundImage(src) };
}

function paintGround(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  ground: { kind: 'token'; color: string } | { kind: 'image'; image: HTMLImageElement },
): void {
  if (ground.kind === 'token') {
    context.fillStyle = ground.color;
    context.fillRect(0, 0, width, height);
    return;
  }
  const { image } = ground;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

/** Paint a subtle, template-matched vector separator between poetry and interpretation. */
function paintDivider(context: CanvasRenderingContext2D, divider: SlideDivider): void {
  const { style, x, y, width } = divider;
  const half = width / 2;
  const ruleColor = tokenValue(divider.ruleColor);
  const accentColor = tokenValue(divider.accentColor);

  context.save();
  context.strokeStyle = ruleColor;
  context.fillStyle = accentColor;
  context.lineCap = 'round';
  context.lineJoin = 'round';

  if (style === 'hairline') {
    context.globalAlpha = 0.72;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(x - half * 0.65, y);
    context.lineTo(x + half * 0.65, y);
    context.stroke();
    context.restore();
    return;
  }

  if (style === 'double-dot') {
    context.globalAlpha = 0.6;
    context.lineWidth = 1.25;
    context.beginPath();
    context.moveTo(x - half, y);
    context.lineTo(x - 28, y);
    context.moveTo(x + 28, y);
    context.lineTo(x + half, y);
    context.stroke();
    context.globalAlpha = 0.85;
    for (const dx of [-12, 0, 12]) {
      context.beginPath();
      context.arc(x + dx, y, dx === 0 ? 3.2 : 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    return;
  }

  if (style === 'star') {
    context.globalAlpha = 0.52;
    context.lineWidth = 1.25;
    context.beginPath();
    context.moveTo(x - half, y);
    context.lineTo(x - 22, y);
    context.moveTo(x + 22, y);
    context.lineTo(x + half, y);
    context.stroke();
    // Subtle 4-point starlight sparkle.
    context.globalAlpha = 0.9;
    const outer = 9;
    const inner = 2.6;
    context.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? outer : inner;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.restore();
    return;
  }

  if (style === 'leaf') {
    context.globalAlpha = 0.62;
    context.lineWidth = 1.3;
    context.beginPath();
    context.moveTo(x - half, y);
    context.lineTo(x - 26, y);
    context.moveTo(x + 26, y);
    context.lineTo(x + half, y);
    context.stroke();
    // Tiny paired sage leaves flanking a burgundy floral bud.
    context.fillStyle = ruleColor;
    context.globalAlpha = 0.72;
    for (const dir of [-1, 1]) {
      context.beginPath();
      context.moveTo(x + dir * 7, y);
      context.quadraticCurveTo(x + dir * 13, y - 5.5, x + dir * 20, y);
      context.quadraticCurveTo(x + dir * 13, y + 5.5, x + dir * 7, y);
      context.fill();
    }
    context.fillStyle = accentColor;
    context.globalAlpha = 0.88;
    context.beginPath();
    context.moveTo(x, y - 5);
    context.lineTo(x + 4.5, y);
    context.lineTo(x, y + 5);
    context.lineTo(x - 4.5, y);
    context.closePath();
    context.fill();
    context.restore();
    return;
  }

  // `ornate` — classic manuscript rule with hollow antique-gold diamond.
  context.globalAlpha = 0.62;
  context.lineWidth = 1.4;
  context.beginPath();
  context.moveTo(x - half, y);
  context.lineTo(x - 22, y);
  context.moveTo(x + 22, y);
  context.lineTo(x + half, y);
  context.stroke();
  context.strokeStyle = accentColor;
  context.globalAlpha = 0.82;
  context.lineWidth = 1.4;
  context.beginPath();
  context.moveTo(x, y - 7);
  context.lineTo(x + 10, y);
  context.lineTo(x, y + 7);
  context.lineTo(x - 10, y);
  context.closePath();
  context.stroke();
  context.globalAlpha = 0.9;
  context.beginPath();
  context.arc(x, y, 2.2, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** Paint the subtle centered 4-petal rosette/diamond between hemistichs (Ganjoor style). */
function paintCoupletMark(context: CanvasRenderingContext2D, mark: CoupletMark): void {
  const { x, y, size } = mark;
  context.save();
  context.fillStyle = tokenValue(mark.color);
  context.globalAlpha = 0.78;
  // Crisp 4-petal Persian rosette (matching the classic Ganjoor `❖` separator).
  const offset = size * 0.62;
  const r = size * 0.38;
  for (const [dx, dy] of [
    [0, -offset],
    [offset, 0],
    [0, offset],
    [-offset, 0],
  ]) {
    context.beginPath();
    context.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 0.92;
  context.beginPath();
  context.arc(x, y, r * 0.45, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

async function paintSlidePlan(
  plan: SlidePlan,
  template: ShareTemplate,
  record: DrawResponse,
  ground: { kind: 'token'; color: string } | { kind: 'image'; image: HTMLImageElement },
  fonts: string[],
): Promise<CardImage> {
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) throw new CardError('canvas', 'the canvas has no 2d context');

  paintGround(context, plan.width, plan.height, ground);

  for (const divider of plan.dividers) {
    paintDivider(context, divider);
  }

  for (const mark of plan.coupletMarks) {
    paintCoupletMark(context, mark);
  }

  const rects: TextRect[] = [];
  const sizes: Record<SlotName, number> = {
    number: 0,
    matla: plan.poemSize,
    faal: plan.faalSize,
    wordmark: 0,
    domain: 0,
  };

  context.save();
  context.direction = 'rtl';
  context.textBaseline = 'middle';

  for (const line of plan.lines) {
    context.font = shorthand(line.font, line.size);
    context.fillStyle = tokenValue(line.color);
    context.textAlign = line.align;

    // Subtle visual restraint on secondary brand mark/domain.
    context.globalAlpha =
      line.slot === 'domain' ? 0.72 : line.slot === 'wordmark' ? 0.85 : 1;

    context.fillText(line.text, line.x, line.y);

    const measuredW = context.measureText(line.text).width;
    const leftX =
      line.align === 'center'
        ? line.x - measuredW / 2
        : line.align === 'right'
          ? line.x - measuredW
          : line.x;

    rects.push({
      slot: line.slot,
      text: line.text,
      x: leftX,
      y: line.y - line.lineHeight / 2,
      width: measuredW,
      height: line.lineHeight,
    });

    if (sizes[line.slot] === 0) sizes[line.slot] = line.size;
  }
  context.restore();

  const blob = await toBlob(canvas);
  const fileName =
    plan.count > 1
      ? `fal-hafez-${record.ghazal.number}-${plan.index + 1}.png`
      : `fal-hafez-${record.ghazal.number}.png`;

  return {
    blob,
    templateId: template.id,
    mode: plan.mode,
    slideIndex: plan.index,
    slideCount: plan.count,
    fileName,
    width: plan.width,
    height: plan.height,
    field: plan.field,
    rects,
    fonts,
    sizes,
  };
}

/**
 * Render ALL slides for a record, template, and content mode.
 * Returns one PNG per slide (1 slide when content fits comfortably, 2+ for long content).
 */
export async function renderSlides(
  record: DrawResponse,
  template: ShareTemplate,
  options: Omit<RenderOptions, 'slideIndex'>,
): Promise<CardImage[]> {
  const mode: ShareMode = options.mode ?? 'both';
  const [fonts, ground] = await Promise.all([
    loadStudioFonts(template, record, mode),
    resolveGround(template, options.base),
  ]);

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) throw new CardError('canvas', 'the canvas has no 2d context');

  const measure = (text: string, fontKey: string, size: number) => {
    const font = template.fonts[fontKey];
    if (!font) throw new CardError('template', `undeclared font ${fontKey}`);
    measureCtx.font = shorthand(font, size);
    return measureCtx.measureText(text).width;
  };

  const plans = buildSlidePlans(record, template, mode, measure);
  const results: CardImage[] = [];
  for (const plan of plans) {
    results.push(await paintSlidePlan(plan, template, record, ground, fonts));
  }
  return results;
}

/** Render one slide (defaults to slide 0). */
export async function renderCard(
  record: DrawResponse,
  template: ShareTemplate,
  options: RenderOptions,
): Promise<CardImage> {
  const slides = await renderSlides(record, template, {
    base: options.base,
    mode: options.mode,
  });
  const index = Math.min(slides.length - 1, Math.max(0, options.slideIndex ?? 0));
  return slides[index];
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
 * True when `<a download>` on a `blob:` URL cannot be trusted to save.
 *
 * iOS Safari (and iPadOS, which reports a Mac user agent) ignores the
 * `download` attribute for blob URLs and gives no error, and embedded
 * webviews (Instagram, Telegram, WhatsApp, a bare Android `wv`) block the
 * navigation outright. The click still fires, so a caller that treats
 * `downloadCard()` as success would claim a save that never happened.
 *
 * `userAgent`/`maxTouchPoints` are parameters so the unit suite can read the
 * rule without a browser.
 */
export function saveNeedsShareSheet(
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  maxTouchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints,
): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return true;
  return /(?:^|[\s(])wv(?:[\s);]|$)|FBAN|FBAV|Instagram|Telegram|WhatsApp|Line\//i.test(userAgent);
}

/**
 * Show one rendered card in a new tab so the person can long-press it into
 * their photo library — the fallback when a share sheet is not available.
 * Returns false when the browser blocks the tab, so the caller can fall back
 * to `downloadCard()` instead of promising a save.
 */
export function openCard(card: CardImage): boolean {
  const url = URL.createObjectURL(card.blob);
  const opened = window.open(url, '_blank');
  if (!opened) {
    URL.revokeObjectURL(url);
    return false;
  }
  opened.opener = null;
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Save one rendered card via temporary `<a download>` and object URL. */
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1_500);
}

/** Save one or more slides cleanly. */
export function downloadCards(cards: CardImage[]): void {
  cards.forEach((card, index) => {
    if (index === 0) downloadCard(card);
    else window.setTimeout(() => downloadCard(card), index * 280);
  });
}

/** True when the browser can share PNG File objects through the native Share API. */
export function canNativeShareFiles(): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([0])], 'probe.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Share one or more PNG cards using the native Share API. */
export async function shareCardsNative(
  cards: CardImage[],
  title: string,
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canNativeShareFiles() || cards.length === 0) return 'unsupported';
  const files = cards.map(
    (card) => new File([card.blob], card.fileName, { type: 'image/png' }),
  );
  const canAll = navigator.canShare({ files });
  const payload = canAll ? { files, title } : { files: [files[0]], title };
  try {
    await navigator.share(payload);
    return 'shared';
  } catch (reason) {
    if (reason instanceof Error && reason.name === 'AbortError') return 'cancelled';
    throw reason;
  }
}
