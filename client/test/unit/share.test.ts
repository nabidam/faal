// Unit suite — U6. Two obligations, both pure enough to run in Node:
//
// 1. **RTL wrapping with ZWNJ** (R10): no word is broken, a ZWNJ cluster stays
//    one token, a paragraph break is a hard break, and the only truncation is
//    the declared `maxLines` ellipsis.
// 2. **Templates are data** (R11): the loader reads `index.json` at runtime, so
//    a third manifest dropped beside the shipped two appears as a third option
//    with no code change; a manifest missing a required field, or whose slot
//    escapes its field, is rejected instead of painted.
//
// The loader is exercised against a temp directory served by a fetch stub —
// the same call shape the browser makes against `/app/templates/`, so the test
// covers the real parse path rather than a hand-fed object.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  TemplateError,
  loadTemplates,
  parseIndex,
  parseTemplate,
  type ShareTemplate,
} from '../../src/share/templates';
import { cardLines, ellipsize, wrapText } from '../../src/share/wrap';

/** A deterministic stand-in for `ctx.measureText`: 10 px a character. */
const measure = (text: string) => text.length * 10;

describe('wrapText', () => {
  const ZWNJ = '\u200c';

  it('keeps a ZWNJ cluster whole and never breaks a word', () => {
    const line = `دل من ${`می${ZWNJ}شود`} ${`بی${ZWNJ}قرار`} و ${`جانم${ZWNJ}فدا`} تو ${`نیست${ZWNJ}جز`} تو`;
    const words = line.split(/\s+/);
    const lines = wrapText(line, measure, 100);

    // Every output token is one of the input tokens: nothing was cut mid-word,
    // and no ZWNJ was turned into a break opportunity.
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
    const lines = wrapText('کوتاه\nبلندتر از آن که در یک خط جا شود', measure, 100);
    expect(lines[0]).toBe('کوتاه');
    expect(lines[1].startsWith('بلندتر')).toBe(true);
    expect(lines.length).toBeGreaterThan(2);
  });

  it('keeps an unbreakable word on its own line instead of cutting it', () => {
    const long = `یک${ZWNJ}واژهٔ${ZWNJ}بسیار${ZWNJ}بلند`;
    expect(wrapText(long, measure, 10)).toEqual([long]);
  });

  it('ellipsises whole words only, and still fits the width', () => {
    const clipped = ellipsize('ای صاحب فال دل پاکی داری', measure, 120);
    expect(clipped.endsWith('…')).toBe(true);
    expect(measure(clipped)).toBeLessThanOrEqual(120);
    expect(clipped).not.toContain('دا…');
  });

  it('clips to maxLines with one ellipsis and leaves an unbounded block alone', () => {
    const text = 'ای صاحب فال کاری را که در نظر داری و در پیش گرفته‌ای کاری بسیار دشوار است';
    const clipped = cardLines(text, measure, 200, 2);
    expect(clipped).toHaveLength(2);
    expect(clipped[1].endsWith('…')).toBe(true);
    expect(clipped.every((line) => measure(line) <= 200)).toBe(true);
    expect(cardLines(text, measure, 200).length).toBeGreaterThan(2);
  });
});

const here = fileURLToPath(new URL('../..', import.meta.url));
const TEMPLATES = join(here, 'public', 'templates');
const SHIPPED = ['kaghaz', 'shab'];

function shipped(id: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(TEMPLATES, `${id}.json`), 'utf8')) as Record<string, unknown>;
}

/** A fetch that answers `/app/templates/<file>` out of a directory. */
function serve(directory: string): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://faal.test');
    const file = url.pathname.replace(/^\/app\/templates\//, '');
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
      writeFileSync(join(directory, `${id}.png`), 'preview', 'utf8');
    }

    // The third template: a copy of a shipped manifest under a new id/label and
    // token ground — exactly the files a designer would drop in, nothing else.
    const third = shipped('shab');
    third.id = 'sabz';
    third.label = 'سبز';
    third.preview = 'sabz.png';
    third.ground = { kind: 'token', token: '--ink-800' };
    writeFileSync(join(directory, 'sabz.json'), JSON.stringify(third), 'utf8');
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

  it('offers a third template installed as files, with no code change (R11)', async () => {
    const list = await loadTemplates({ base: '/app/', fetch: serve(directory) });
    expect(list.rejected).toEqual([]);
    expect(list.templates.map((template: ShareTemplate) => template.id)).toEqual([
      'kaghaz',
      'shab',
      'sabz',
    ]);
    expect(list.templates.map((template) => template.label)).toEqual(['کاغذ', 'شب', 'سبز']);
    expect(list.templates[2].ground).toEqual({ kind: 'token', token: '--ink-800' });
  });

  it('drops only the manifest that does not validate', async () => {
    const broken = shipped('shab');
    delete (broken.slots as Record<string, unknown>).faal;
    writeFileSync(join(directory, 'sabz.json'), JSON.stringify(broken), 'utf8');

    const list = await loadTemplates({ base: '/app/', fetch: serve(directory) });
    expect(list.templates.map((template) => template.id)).toEqual(['kaghaz', 'shab']);
    expect(list.rejected.map((entry) => entry.id)).toEqual(['sabz']);
  });

  it('accepts the shipped manifests as they are', () => {
    for (const id of SHIPPED) {
      const template = parseTemplate(shipped(id), id);
      expect(template.size).toEqual([1080, 1920]);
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
    }
  });

  it('rejects a manifest missing a required field', () => {
    const noField = shipped('kaghaz');
    delete noField.field;
    expect(() => parseTemplate(noField, 'kaghaz')).toThrow(TemplateError);

    const noWordmark = shipped('kaghaz');
    delete noWordmark.wordmark;
    expect(() => parseTemplate(noWordmark, 'kaghaz')).toThrow(TemplateError);

    const noFont = shipped('kaghaz');
    delete (noFont.slots as Record<string, Record<string, unknown>>).matla.font;
    expect(() => parseTemplate(noFont, 'kaghaz')).toThrow(TemplateError);

    const badGround = shipped('kaghaz');
    badGround.ground = { kind: 'gradient' };
    expect(() => parseTemplate(badGround, 'kaghaz')).toThrow(TemplateError);

    // R10 fixes the card at 1080×1920; a manifest cannot resize the product.
    const badSize = shipped('kaghaz');
    badSize.size = [900, 1600];
    expect(() => parseTemplate(badSize, 'kaghaz')).toThrow(/1080.*1920/);
  });

  it('rejects a slot that escapes its field, and an id that disagrees with its file', () => {
    const escaped = shipped('kaghaz');
    (escaped.slots as Record<string, Record<string, unknown>>).faal.box = [0.9, 0.5, 0.2, 0.1];
    expect(() => parseTemplate(escaped, 'kaghaz')).toThrow(/escapes the field/);

    expect(() => parseTemplate(shipped('kaghaz'), 'shab')).toThrow(/declares the id/);
  });

  it('rejects an index with no ids or a repeated id', () => {
    expect(() => parseIndex({ templates: [] })).toThrow(TemplateError);
    expect(() => parseIndex({ templates: ['a', 'a'] })).toThrow(TemplateError);
    expect(() => parseIndex({ templates: [1] })).toThrow(TemplateError);
    expect(parseIndex({ templates: ['a'] })).toEqual(['a']);
  });
});
