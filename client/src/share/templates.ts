// Share templates as data — R11, client/DESIGN.md § Share card contract.
//
// A template is a preview PNG plus a manifest, both fetched at runtime from
// `/templates/` (served from `client/public/templates/`, which Astro copies
// to `dist/` — the app's own root). Nothing here is imported at build time, so
// dropping `<id>.png`, `<id>.json` and an index entry adds a template with no
// rebuild and no code change.
//
// The loader has **no allowlist**: it asks `index.json` which ids exist, fetches
// each `<id>.json`, and validates its shape. Any manifest that satisfies the
// schema below is a template the renderer can paint, because the layout
// vocabulary (ground, field, slots) is declared in the file rather than switched
// on the id in code. A manifest that is missing a required field is rejected —
// `parseTemplate` throws `TemplateError`, and `loadTemplates` drops that one id
// while the rest of the sheet still lists (one bad file must not empty the
// chooser). `rejected` reports what was dropped so a test can see it.
//
// Vocabulary, all in the manifest:
//
//   size     [width, height] of the card in px — 1080×1920 today.
//   ground   { kind: "token", token: "--paper" }        a token colour, or
//            { kind: "image", image: "../assets/..." }  a supplied asset.
//   field    [x0, y0, x1, y1] as fractions of `size`: the one rectangle every
//            text block must stay inside (on the still-based template it is the
//            page's own measured ornament-free rect).
//   slots    named text blocks; each box is [x, y, w, h] as fractions of
//            `size`, `size` and `lineHeight` are card px / multiplier, `color`
//            names a token and `font` names an entry in `fonts`.
//   fonts    id → { family, weight }: the renderer awaits each face before the
//            first glyph is drawn and fails hard if one is missing.
//
// Colours are token names, never hex: the renderer reads the value from the
// document's own custom properties, so a colour change stays in tokens.css.

export type SlotName = 'number' | 'matla' | 'faal' | 'wordmark' | 'domain';

/** Content modes supported by the sharing studio. */
export type ShareMode = 'poetry' | 'both' | 'faal';

export type DividerStyle = 'ornate' | 'double-dot' | 'hairline' | 'star' | 'leaf';

export interface StudioPalette {
  text: string;
  soft: string;
  accent: string;
  rule: string;
}

/** Optional studio styling metadata declared in a template manifest. */
export interface StudioConfig {
  divider: DividerStyle;
  palette: StudioPalette;
  poemFont: string;
  faalFont: string;
  headingFont: string;
  wordmarkFont: string;
  domainFont: string;
  /** Optional [y0, y1] fraction inside `field` reserving a separated brand footer band. */
  brandBand?: [number, number];
}

const DIVIDER_STYLES: readonly DividerStyle[] = [
  'ornate',
  'double-dot',
  'hairline',
  'star',
  'leaf',
];

/** Draw order, top to bottom. Fixed because it is the card's layout, not the
 *  template's: a template describes boxes, not a z-order. */
export const SLOT_ORDER: readonly SlotName[] = [
  'number',
  'matla',
  'faal',
  'wordmark',
  'domain',
];

export interface FontSpec {
  family: string;
  weight: number;
}

export type Ground =
  | { kind: 'token'; token: string }
  | { kind: 'image'; image: string };

export interface SlotSpec {
  /** [x, y, w, h] as fractions of the card size. */
  box: [number, number, number, number];
  /** Type size in card px. */
  size: number;
  /** Line height as a multiplier of `size`. */
  lineHeight: number;
  /** A token name, e.g. `--ink-brown`. */
  color: string;
  /** A key in `fonts`. */
  font: string;
  /** When set, the block is clipped to this many lines with an ellipsis. The
   *  card cannot scroll, so this is the product's only truncation. */
  maxLines?: number;
}

export interface ShareTemplate {
  id: string;
  /** Persian name for the chooser (U7's radios). */
  label: string;
  /** Preview PNG, relative to `/templates/`. */
  preview: string;
  size: [number, number];
  ground: Ground;
  /** [x0, y0, x1, y1] as fractions of `size`. */
  field: [number, number, number, number];
  fonts: Record<string, FontSpec>;
  wordmark: string;
  domain: string;
  slots: Record<SlotName, SlotSpec>;
  /** Optional studio composition hints; defaults derive from `slots`. */
  studio?: StudioConfig;
}

/** What the chooser needs to list a template: no layout, no colours. */
export interface TemplateOption {
  id: string;
  label: string;
  preview: string;
  /** Absolute-or-base-relative URL of the preview PNG. */
  previewUrl: string;
}

export interface TemplateList {
  templates: ShareTemplate[];
  /** Ids whose manifest did not validate, with the reason — never rendered. */
  rejected: { id: string; reason: string }[];
}

export class TemplateError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'TemplateError';
  }
}

/** A fraction of the card, in [0, 1]. */
function fraction(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new TemplateError(`${field} must be a fraction between 0 and 1`);
  }
  return value;
}

function positive(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new TemplateError(`${field} must be a positive number`);
  }
  return value;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TemplateError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TemplateError(`${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function token(value: unknown, field: string): string {
  const name = text(value, field);
  if (!name.startsWith('--')) throw new TemplateError(`${field} must name a token (--…)`);
  return name;
}

/** A fixed-length tuple of fractions of the card. */
function tuple(value: unknown, field: string, length: 2 | 4): number[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new TemplateError(`${field} must be an array of ${length} numbers`);
  }
  return value.map((entry, index) => fraction(entry, `${field}[${index}]`));
}

/** A fixed-length tuple of plain numbers (the card size, in px). */
function dimensions(value: unknown, field: string, length: 2): number[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new TemplateError(`${field} must be an array of ${length} numbers`);
  }
  return value.map((entry, index) => positive(entry, `${field}[${index}]`));
}

const EPSILON = 1e-6;

/** `index.json` is `{"templates": ["id", …]}` — ids only, no layout. */
export function parseIndex(value: unknown): string[] {
  const root = record(value, 'index.json');
  const entries = root.templates;
  if (!Array.isArray(entries)) throw new TemplateError('index.json has no templates array');
  const ids: string[] = [];
  for (const [index, entry] of entries.entries()) {
    const id = text(entry, `index.json templates[${index}]`);
    if (ids.includes(id)) throw new TemplateError(`index.json names ${id} twice`);
    ids.push(id);
  }
  if (ids.length === 0) throw new TemplateError('index.json lists no template');
  return ids;
}

/**
 * One `<id>.json`, validated. `expectedId` is the index entry the file was
 * fetched for: a manifest whose own `id` disagrees with its filename is a
 * deploy mistake, not a template.
 */
export function parseTemplate(value: unknown, expectedId: string): ShareTemplate {
  const root = record(value, `${expectedId}.json`);

  const id = text(root.id, `${expectedId}.json id`);
  if (id !== expectedId) {
    throw new TemplateError(`${expectedId}.json declares the id ${id}`);
  }
  const label = text(root.label, `${expectedId}.json label`);
  const preview = text(root.preview, `${expectedId}.json preview`);

  const size = dimensions(root.size, `${expectedId}.json size`, 2);
  // R10: the card is exactly 1080×1920. A template cannot resize the product.
  if (size[0] !== 1080 || size[1] !== 1920) {
    throw new TemplateError(`${expectedId}.json size must be [1080, 1920]`);
  }

  const field = tuple(root.field, `${expectedId}.json field`, 4) as [
    number,
    number,
    number,
    number,
  ];
  if (field[2] <= field[0] || field[3] <= field[1]) {
    throw new TemplateError(`${expectedId}.json field is inverted`);
  }

  const rawFonts = record(root.fonts, `${expectedId}.json fonts`);
  const fonts: Record<string, FontSpec> = {};
  for (const [key, raw] of Object.entries(rawFonts)) {
    const font = record(raw, `${expectedId}.json fonts.${key}`);
    fonts[key] = {
      family: text(font.family, `${expectedId}.json fonts.${key}.family`),
      weight: positive(font.weight, `${expectedId}.json fonts.${key}.weight`),
    };
  }
  if (Object.keys(fonts).length === 0) {
    throw new TemplateError(`${expectedId}.json declares no fonts`);
  }

  const rawGround = record(root.ground, `${expectedId}.json ground`);
  let ground: Ground;
  if (rawGround.kind === 'token') {
    ground = { kind: 'token', token: token(rawGround.token, `${expectedId}.json ground.token`) };
  } else if (rawGround.kind === 'image') {
    ground = { kind: 'image', image: text(rawGround.image, `${expectedId}.json ground.image`) };
  } else {
    throw new TemplateError(`${expectedId}.json ground.kind must be "token" or "image"`);
  }

  const rawSlots = record(root.slots, `${expectedId}.json slots`);
  const slots = {} as Record<SlotName, SlotSpec>;
  for (const name of SLOT_ORDER) {
    const raw = record(rawSlots[name], `${expectedId}.json slots.${name}`);
    const box = tuple(raw.box, `${expectedId}.json slots.${name}.box`, 4) as [
      number,
      number,
      number,
      number,
    ];
    if (box[2] <= 0 || box[3] <= 0) {
      throw new TemplateError(`${expectedId}.json slots.${name}.box has no area`);
    }
    // DESIGN.md: "a template whose slots escape its field is a manifest error
    // the renderer must reject, not paint."
    if (
      box[0] < field[0] - EPSILON ||
      box[1] < field[1] - EPSILON ||
      box[0] + box[2] > field[2] + EPSILON ||
      box[1] + box[3] > field[3] + EPSILON
    ) {
      throw new TemplateError(`${expectedId}.json slots.${name} escapes the field`);
    }

    const font = text(raw.font, `${expectedId}.json slots.${name}.font`);
    if (!(font in fonts)) {
      throw new TemplateError(`${expectedId}.json slots.${name}.font is not declared in fonts`);
    }

    const spec: SlotSpec = {
      box,
      size: positive(raw.size, `${expectedId}.json slots.${name}.size`),
      lineHeight: positive(raw.lineHeight, `${expectedId}.json slots.${name}.lineHeight`),
      color: token(raw.color, `${expectedId}.json slots.${name}.color`),
      font,
    };
    if (raw.maxLines !== undefined) {
      const maxLines = positive(raw.maxLines, `${expectedId}.json slots.${name}.maxLines`);
      if (!Number.isInteger(maxLines)) {
        throw new TemplateError(`${expectedId}.json slots.${name}.maxLines must be an integer`);
      }
      spec.maxLines = maxLines;
    }
    slots[name] = spec;
  }

  let studio: StudioConfig | undefined;
  if (root.studio !== undefined) {
    const rawStudio = record(root.studio, `${expectedId}.json studio`);
    const divider = text(rawStudio.divider, `${expectedId}.json studio.divider`);
    if (!(DIVIDER_STYLES as readonly string[]).includes(divider)) {
      throw new TemplateError(
        `${expectedId}.json studio.divider must be one of ${DIVIDER_STYLES.join(', ')}`,
      );
    }
    const rawPalette = record(rawStudio.palette, `${expectedId}.json studio.palette`);
    const palette: StudioPalette = {
      text: token(rawPalette.text, `${expectedId}.json studio.palette.text`),
      soft: token(rawPalette.soft, `${expectedId}.json studio.palette.soft`),
      accent: token(rawPalette.accent, `${expectedId}.json studio.palette.accent`),
      rule: token(rawPalette.rule, `${expectedId}.json studio.palette.rule`),
    };
    const pickFont = (key: string) => {
      const name = text(rawStudio[key], `${expectedId}.json studio.${key}`);
      if (!(name in fonts)) {
        throw new TemplateError(
          `${expectedId}.json studio.${key} is not declared in fonts`,
        );
      }
      return name;
    };
    studio = {
      divider: divider as DividerStyle,
      palette,
      poemFont: pickFont('poemFont'),
      faalFont: pickFont('faalFont'),
      headingFont: pickFont('headingFont'),
      wordmarkFont: pickFont('wordmarkFont'),
      domainFont: pickFont('domainFont'),
    };
    if (rawStudio.brandBand !== undefined) {
      const band = tuple(rawStudio.brandBand, `${expectedId}.json studio.brandBand`, 2) as [
        number,
        number,
      ];
      if (band[1] <= band[0]) {
        throw new TemplateError(`${expectedId}.json studio.brandBand is inverted`);
      }
      if (band[0] < field[1] - EPSILON || band[1] > field[3] + EPSILON) {
        throw new TemplateError(`${expectedId}.json studio.brandBand escapes the field`);
      }
      studio.brandBand = band;
    }
  }

  return {
    id,
    label,
    preview,
    size: [size[0], size[1]],
    ground,
    field,
    fonts,
    wordmark: text(root.wordmark, `${expectedId}.json wordmark`),
    domain: text(root.domain, `${expectedId}.json domain`),
    slots,
    ...(studio ? { studio } : {}),
  };
}

/** Resolve studio config for any manifest, deriving sane defaults for legacy manifests. */
export function resolveStudio(template: ShareTemplate): StudioConfig {
  if (template.studio) return template.studio;
  return {
    divider: 'hairline',
    palette: {
      text: template.slots.matla.color,
      soft: template.slots.faal.color,
      accent: template.slots.number.color,
      rule: template.slots.number.color,
    },
    poemFont: template.slots.matla.font,
    faalFont: template.slots.faal.font,
    headingFont: template.slots.number.font,
    wordmarkFont: template.slots.wordmark.font,
    domainFont: template.slots.domain.font,
  };
}

/** `/templates/<file>` for a base such as `/`. */
export function templateUrl(base: string, file: string): string {
  return `${base.endsWith('/') ? base : `${base}/`}templates/${file}`;
}

/** Resolve a manifest's own relative asset (a preview, a ground image). */
export function resolveTemplateAsset(base: string, file: string, documentUrl: string): string {
  return new URL(file, new URL(templateUrl(base, ''), documentUrl)).toString();
}

export interface LoadOptions {
  /** The app's base, e.g. `/` — the island's `base` prop. */
  base: string;
  /** Injected so the unit suite can serve a temp directory as a template set. */
  fetch?: typeof fetch;
}

async function readJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url);
  if (!response.ok) throw new TemplateError(`${url} answered ${response.status}`);
  return (await response.json()) as unknown;
}

/** The option list a chooser renders — manifest load is parallel, one bad file
 *  is dropped rather than failing the sheet. */
export async function loadTemplates(options: LoadOptions): Promise<TemplateList> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const ids = parseIndex(await readJson(templateUrl(options.base, 'index.json'), fetcher));

  const settled = await Promise.all(
    ids.map(async (id) => {
      try {
        const value = await readJson(templateUrl(options.base, `${id}.json`), fetcher);
        return { ok: true as const, template: parseTemplate(value, id) };
      } catch (reason) {
        return {
          ok: false as const,
          rejected: { id, reason: reason instanceof Error ? reason.message : 'unreadable' },
        };
      }
    }),
  );

  const templates: ShareTemplate[] = [];
  const rejected: { id: string; reason: string }[] = [];
  for (const entry of settled) {
    if (entry.ok) templates.push(entry.template);
    else rejected.push(entry.rejected);
  }
  return { templates, rejected };
}

/** One manifest, for the render path — a bad id here is a hard error. */
export async function loadTemplate(options: LoadOptions & { id: string }): Promise<ShareTemplate> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const value = await readJson(templateUrl(options.base, `${options.id}.json`), fetcher);
  return parseTemplate(value, options.id);
}

/**
 * The preview of the template the sheet opens on — `index.json`'s first entry.
 *
 * The reading page shows one real template thumbnail before the sheet exists,
 * and R11 says the client must not name a template: the index names its first
 * id, that manifest names its preview file, and the caller receives the file.
 * Two small fetches, and a template the owner reorders or renames needs no code
 * change. A failure is the caller's to absorb (no thumbnail is not an error).
 */
export async function loadDefaultPreview(options: LoadOptions): Promise<string> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const ids = parseIndex(await readJson(templateUrl(options.base, 'index.json'), fetcher));
  const [id] = ids;
  if (!id) throw new TemplateError('index.json lists no template');
  const value = await readJson(templateUrl(options.base, `${id}.json`), fetcher);
  return parseTemplate(value, id).preview;
}

export function toOptions(base: string, list: TemplateList, documentUrl: string): TemplateOption[] {
  return list.templates.map((template) => ({
    id: template.id,
    label: template.label,
    preview: template.preview,
    previewUrl: resolveTemplateAsset(base, template.preview, documentUrl),
  }));
}
