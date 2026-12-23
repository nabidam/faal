// Unit suite — share composer & dynamic layout engine.
//
// 1. RTL wrapping with ZWNJ (R10): no word is broken, ZWNJ stays intact.
// 2. Templates are data (R11): runtime index + manifest validation for all 6
//    shipped templates plus optional `studio` metadata.
// 3. Dynamic layout & multi-slide pagination (`layout.ts`): preserves all
//    couplets in order, never splits a couplet across slides, never drops
//    interpretation text, keeps every line inside `template.field`, supports all
//    3 content modes (`poetry`, `both`, `faal`).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DrawResponse } from '../../src/corpus/types';
import { buildSlidePlans, type FontMeasure } from '../../src/share/layout';
import { saveNeedsShareSheet } from '../../src/share/render';
import {
  TemplateError,
  loadDefaultPreview,
  loadTemplates,
  parseIndex,
  parseTemplate,
  type ShareTemplate,
} from '../../src/share/templates';
import { cardLines, ellipsize, wrapText } from '../../src/share/wrap';

const measure: FontMeasure = (text, _fontKey, size) => text.length * size * 0.48;
const simpleMeasure = (text: string) => text.length * 10;

describe('wrapText', () => {
  const ZWNJ = '\u200c';

  it('keeps a ZWNJ cluster whole and never breaks a word', () => {
    const line = `دل من ${`می${ZWNJ}شود`} ${`بی${ZWNJ}قرار`} و ${`جانم${ZWNJ}فدا`} تو ${`نیست${ZWNJ}جز`} تو`;
    const words = line.split(/\s+/);
    const lines = wrapText(line, simpleMeasure, 100);

    for (const wrapped of lines) {
      for (const word of wrapped.split(/\s+/)) {
        expect(words).toContain(word);
        expect(word).not.toMatch(/^\u200c/);
      }
    }
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(line);
  });

  it('breaks a paragraph on its own newline before wrapping', () => {
    const lines = wrapText('کوتاه\nبلندتر از آن که در یک خط جا شود', simpleMeasure, 100);
    expect(lines[0]).toBe('کوتاه');
    expect(lines[1].startsWith('بلندتر')).toBe(true);
    expect(lines.length).toBeGreaterThan(2);
  });

  it('keeps an unbreakable word on its own line instead of cutting it', () => {
    const long = `یک${ZWNJ}واژهٔ${ZWNJ}بسیار${ZWNJ}بلند`;
    expect(wrapText(long, simpleMeasure, 10)).toEqual([long]);
  });

  it('ellipsises whole words only, and still fits the width', () => {
    const clipped = ellipsize('ای صاحب فال دل پاکی داری', simpleMeasure, 120);
    expect(clipped.endsWith('…')).toBe(true);
    expect(simpleMeasure(clipped)).toBeLessThanOrEqual(120);
    expect(clipped).not.toContain('دا…');
  });

  it('clips to maxLines with one ellipsis and leaves an unbounded block alone', () => {
    const text = 'ای صاحب فال کاری را که در نظر داری و در پیش گرفته‌ای کاری بسیار دشوار است';
    const clipped = cardLines(text, simpleMeasure, 200, 2);
    expect(clipped).toHaveLength(2);
    expect(clipped[1].endsWith('…')).toBe(true);
    expect(clipped.every((line) => simpleMeasure(line) <= 200)).toBe(true);
    expect(cardLines(text, simpleMeasure, 200).length).toBeGreaterThan(2);
  });
});

const here = fileURLToPath(new URL('../..', import.meta.url));
const TEMPLATES = join(here, 'public', 'templates');
const SHIPPED = ['heritage', 'midnight', 'modern', 'celestial', 'garden-a', 'garden-b'];
const SHIPPED_LABELS = ['میراث', 'نیمه‌شب', 'مدرن', 'آسمانی', 'باغ سرو', 'باغ گل'];

function shipped(id: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(TEMPLATES, `${id}.json`), 'utf8')) as Record<string, unknown>;
}

const corpusSnapshot = JSON.parse(
  readFileSync(join(here, 'src', 'fixtures', 'corpus.json'), 'utf8'),
) as { schema: 1; corpus: string; records: Omit<DrawResponse, 'schema' | 'corpus'>[] };

const stressRecord = JSON.parse(
  readFileSync(join(here, 'test', 'fixtures', 'stress.json'), 'utf8'),
) as DrawResponse;

function makeRecord(index = 0): DrawResponse {
  return {
    schema: corpusSnapshot.schema,
    corpus: corpusSnapshot.corpus,
    ...corpusSnapshot.records[index],
  };
}

function serve(directory: string): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://faal.test');
    const file = url.pathname.replace(/^\/templates\//, '');
    try {
      const body = readFileSync(join(directory, file), 'utf8');
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    } catch {
      return new Response('{}', { status: 404 });
    }
  }) as unknown as typeof fetch;
}

describe('template loader', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'faal-templates-'));

    for (const id of SHIPPED) {
      writeFileSync(join(directory, `${id}.json`), JSON.stringify(shipped(id)), 'utf8');
      writeFileSync(join(directory, `${id}-thumb.jpg`), 'preview', 'utf8');
    }

    const extra = shipped('midnight');
    extra.id = 'sabz';
    extra.label = 'سبز';
    extra.preview = 'sabz.png';
    extra.ground = { kind: 'token', token: '--ink-800' };
    writeFileSync(join(directory, 'sabz.json'), JSON.stringify(extra), 'utf8');
    writeFileSync(join(directory, 'sabz.png'), 'preview', 'utf8');

    writeFileSync(
      join(directory, 'index.json'),
      JSON.stringify({ templates: [...SHIPPED, 'sabz'] }),
      'utf8',
    );
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('offers a seventh template installed as files, with no code change (R11)', async () => {
    const list = await loadTemplates({ base: '/', fetch: serve(directory) });
    expect(list.rejected).toEqual([]);
    expect(list.templates.map((t: ShareTemplate) => t.id)).toEqual([...SHIPPED, 'sabz']);
    expect(list.templates.map((t) => t.label)).toEqual([...SHIPPED_LABELS, 'سبز']);
    expect(list.templates[6].ground).toEqual({ kind: 'token', token: '--ink-800' });
  });

  it('drops only the manifest that does not validate', async () => {
    const broken = shipped('midnight');
    delete (broken.slots as Record<string, unknown>).faal;
    writeFileSync(join(directory, 'sabz.json'), JSON.stringify(broken), 'utf8');

    const list = await loadTemplates({ base: '/', fetch: serve(directory) });
    expect(list.templates.map((t) => t.id)).toEqual(SHIPPED);
    expect(list.rejected.map((entry) => entry.id)).toEqual(['sabz']);
  });

  it('takes the reading page’s preview from the index, not from a named id', async () => {
    const preview = await loadDefaultPreview({ base: '/', fetch: serve(directory) });
    expect(preview).toBe(shipped(SHIPPED[0]).preview);
  });

  it('follows a reordered index: the first entry is the sheet’s own default', async () => {
    writeFileSync(
      join(directory, 'index.json'),
      JSON.stringify({ templates: ['midnight', ...SHIPPED.filter((id) => id !== 'midnight')] }),
      'utf8',
    );
    const preview = await loadDefaultPreview({ base: '/', fetch: serve(directory) });
    expect(preview).toBe(shipped('midnight').preview);
  });

  it('accepts all 6 shipped manifests with valid studio metadata', () => {
    for (const id of SHIPPED) {
      const template = parseTemplate(shipped(id), id);
      expect(template.size).toEqual([1080, 1920]);
      expect(template.studio).toBeDefined();
      expect(Object.keys(template.slots)).toEqual([
        'number',
        'matla',
        'faal',
        'wordmark',
        'domain',
      ]);
      for (const slot of Object.values(template.slots)) {
        expect(slot.color.startsWith('--')).toBe(true);
      }
      const p = template.studio!.palette;
      expect(p.text.startsWith('--')).toBe(true);
      expect(p.soft.startsWith('--')).toBe(true);
      expect(p.accent.startsWith('--')).toBe(true);
      expect(p.rule.startsWith('--')).toBe(true);
    }
  });

  it('rejects a manifest missing a required field', () => {
    const noField = shipped('heritage');
    delete noField.field;
    expect(() => parseTemplate(noField, 'heritage')).toThrow(TemplateError);

    const noWordmark = shipped('heritage');
    delete noWordmark.wordmark;
    expect(() => parseTemplate(noWordmark, 'heritage')).toThrow(TemplateError);

    const noFont = shipped('heritage');
    delete (noFont.slots as Record<string, Record<string, unknown>>).matla.font;
    expect(() => parseTemplate(noFont, 'heritage')).toThrow(TemplateError);

    const badGround = shipped('heritage');
    badGround.ground = { kind: 'gradient' };
    expect(() => parseTemplate(badGround, 'heritage')).toThrow(TemplateError);

    const badSize = shipped('heritage');
    badSize.size = [900, 1600];
    expect(() => parseTemplate(badSize, 'heritage')).toThrow(/1080.*1920/);
  });

  it('rejects a slot or brandBand that escapes its field, and mismatched ids', () => {
    const escaped = shipped('heritage');
    (escaped.slots as Record<string, Record<string, unknown>>).faal.box = [0.9, 0.5, 0.2, 0.1];
    expect(() => parseTemplate(escaped, 'heritage')).toThrow(/escapes the field/);

    const badBand = shipped('modern');
    (badBand.studio as Record<string, unknown>).brandBand = [0.82, 0.99];
    expect(() => parseTemplate(badBand, 'modern')).toThrow(/brandBand escapes the field/);

    expect(() => parseTemplate(shipped('heritage'), 'midnight')).toThrow(/declares the id/);
  });

  it('rejects an index with no ids or a repeated id', () => {
    expect(() => parseIndex({ templates: [] })).toThrow(TemplateError);
    expect(() => parseIndex({ templates: ['a', 'a'] })).toThrow(TemplateError);
    expect(() => parseIndex({ templates: [1] })).toThrow(TemplateError);
    expect(parseIndex({ templates: ['a'] })).toEqual(['a']);
  });
});

describe('dynamic layout engine', () => {
  const templates = SHIPPED.map((id) => parseTemplate(shipped(id), id));
  const record = makeRecord(0);

  it('always produces one single image, removes footer texts, uses Ganjoor style, and preserves exact text', () => {
    for (const template of templates) {
      for (const mode of ['poetry', 'both', 'faal'] as const) {
        const plans = buildSlidePlans(record, template, mode, measure);
        expect(plans).toHaveLength(1);

        const plan = plans[0];
        expect(plan.width).toBe(1080);
        expect(plan.height).toBe(1920);
        expect(plan.lines.filter((l) => l.slot === 'wordmark')).toHaveLength(0);
        expect(plan.lines.filter((l) => l.slot === 'domain')).toHaveLength(0);

        for (const line of plan.lines) {
          expect(line.y - line.lineHeight / 2).toBeGreaterThanOrEqual(plan.field.y - 1);
          expect(line.y + line.lineHeight / 2).toBeLessThanOrEqual(
            plan.field.y + plan.field.height + 1,
          );
        }

        if (mode !== 'faal') {
          expect(plan.coupletIndices).toEqual(record.ghazal.couplets.map((_, i) => i));
          expect(plan.poemLayout).toBe('paired');
          expect(plan.coupletMarks).toHaveLength(record.ghazal.couplets.length);
          const centre = plan.field.x + plan.field.width / 2;
          for (const mark of plan.coupletMarks) {
            expect(Math.abs(mark.x - centre)).toBeLessThanOrEqual(0.5);
          }
          // Verify mirrored center alignment: first verse left-aligned, second verse right-aligned,
          // equidistant from the center symbol.
          const matlaLines = plan.lines.filter((l) => l.slot === 'matla');
          for (let i = 0; i < matlaLines.length; i += 2) {
            const first = matlaLines[i];
            const second = matlaLines[i + 1];
            expect(first.align).toBe('left');
            expect(second.align).toBe('right');
            expect(Math.abs((first.x - centre) - (centre - second.x))).toBeLessThanOrEqual(0.5);
          }
          const drawnPoem = plan.lines
            .filter((l) => l.slot === 'matla')
            .map((l) => l.text)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          const originalPoem = record.ghazal.couplets
            .map((c) => `${c.first} ${c.second}`)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          expect(drawnPoem).toBe(originalPoem);
        }

        if (mode !== 'poetry') {
          expect(plan.hasFaal).toBe(true);
          const drawnFaal = plan.lines
            .filter((l) => l.slot === 'faal')
            .map((l) => l.text)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          const originalFaal = record.faal.text.replace(/\s+/g, ' ').trim();
          expect(drawnFaal).toBe(originalFaal);
        }

        if (mode === 'both') {
          expect(plan.poemSize).toBeGreaterThanOrEqual(plan.faalSize);
          expect(plan.dividers.length).toBe(1);
        }
      }
    }
  });

  it('fits even the 25-couplet stress poem onto ONE single image without dropping a verse', () => {
    const template = parseTemplate(shipped('heritage'), 'heritage');
    for (const mode of ['poetry', 'both'] as const) {
      const plans = buildSlidePlans(stressRecord, template, mode, measure);
      expect(plans).toHaveLength(1);
      const plan = plans[0];
      expect(plan.coupletIndices).toEqual(stressRecord.ghazal.couplets.map((_, i) => i));
      if (mode === 'both') expect(plan.hasFaal).toBe(true);
      expect(plan.lines.filter((l) => l.slot === 'wordmark')).toHaveLength(0);
      expect(plan.lines.filter((l) => l.slot === 'domain')).toHaveLength(0);
    }
  });
});

describe('saveNeedsShareSheet', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  const DESKTOP =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const ANDROID_IN_APP = 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 Version/4.0 Chrome/115.0 Mobile Safari/537.36';

  it('treats iOS and touch iPadOS as unable to download a blob', () => {
    expect(saveNeedsShareSheet(IPHONE, 5)).toBe(true);
    expect(saveNeedsShareSheet(IPAD, 5)).toBe(true);
    expect(saveNeedsShareSheet(IPAD, 0)).toBe(false);
  });

  it('treats embedded webviews as unable to download a blob', () => {
    expect(saveNeedsShareSheet(ANDROID_IN_APP, 5)).toBe(true);
    expect(
      saveNeedsShareSheet(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 302.0.0',
        5,
      ),
    ).toBe(true);
  });

  it('leaves desktop browsers on the download path', () => {
    expect(saveNeedsShareSheet(DESKTOP, 0)).toBe(false);
    expect(saveNeedsShareSheet(DESKTOP, 1)).toBe(false);
  });
});
