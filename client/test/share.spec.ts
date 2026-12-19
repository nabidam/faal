// The share composer e2e — U6's module obligation: R10 and R11.
//
// There is no sheet yet (U7 builds it on this composer), so the spec drives the
// documented seam, `window.__faalShare` (client/src/share/seam.ts), exactly as
// the future sheet will drive the modules: list the runtime templates, render
// one card for the record the page actually drew, read the PNG back, and take a
// real download. The seam returns the bytes as base64 plus the layout it
// produced, so the assertions below can check the file *and* the geometry.
//
// What is asserted, and why:
// - `sharp` reads the IHDR, so "exactly 1080×1920" is the file's own answer,
//   not a canvas attribute the renderer might have overstated.
// - the PNG signature and the size floor prove the download is a real image.
// - every measured text rect lies inside the template's `field` (R10's "all
//   text inside the template field"), and the matla/فال are in the file.
// - both shipped templates render, including the flat token ground.
// - the template list arrives from `/app/templates/index.json` at runtime: the
//   request is observed, and no template id exists in the built JS (a build-time
//   import would have put it there) — that is R11's "no rebuild, no code change".
//
// The draw is pinned with `Math.random` like the other specs, so the record is
// a real drawn record and the file name can be checked against the number the
// page shows.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';
import sharp from 'sharp';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextRect extends Rect {
  slot: 'number' | 'matla' | 'faal' | 'wordmark' | 'domain';
  text: string;
}

interface SeamCard {
  templateId: string;
  fileName: string;
  width: number;
  height: number;
  field: Rect;
  rects: TextRect[];
  fonts: string[];
  sizes: Record<string, number>;
  png: string;
}

interface SeamOption {
  id: string;
  label: string;
  preview: string;
  previewUrl: string;
}

interface FixtureRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
  };
  faal: { text: string };
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { schema: number; corpus: string; records: FixtureRecord[] };

/** A record with a long matla and a long فال — the layout's worst case of the
 *  shipped thirty, not the easiest one. */
const PINNED_INDEX = snapshot.records.reduce(
  (best, record, index) =>
    record.ghazal.couplets[0].first.length + record.ghazal.couplets[0].second.length >
    snapshot.records[best].ghazal.couplets[0].first.length +
      snapshot.records[best].ghazal.couplets[0].second.length
      ? index
      : best,
  0,
);
const RECORD = snapshot.records[PINNED_INDEX];
/** The wire envelope the corpus delivers: a fixture record plus its snapshot. */
const PAYLOAD = { schema: snapshot.schema, corpus: snapshot.corpus, ...RECORD };

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const faDigits = (value: number) => String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Enter the page with the draw pinned, so the number on screen is `RECORD`. */
async function enterReading(page: Page) {
  await page.addInitScript(
    ({ index, count }) => {
      Math.random = () => (index + 0.5) / count;
    },
    { index: PINNED_INDEX, count: snapshot.records.length },
  );

  await page.goto('/app/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  await expect(page.locator('.page__number')).toContainText(faDigits(RECORD.ghazal.number));
}

function seamList(page: Page) {
  return page.evaluate(async () => {
    const seam = (
      window as unknown as { __faalShare: { list: () => Promise<unknown[]> } }
    ).__faalShare;
    return (await seam.list()) as unknown;
  }) as Promise<SeamOption[]>;
}

function seamRender(page: Page, templateId: string) {
  return page.evaluate(
    async ({ id, record }) => {
      const seam = (
        window as unknown as {
          __faalShare: { render: (options: unknown) => Promise<unknown> };
        }
      ).__faalShare;
      return (await seam.render({ templateId: id, record })) as unknown;
    },
    { id: templateId, record: PAYLOAD },
  ) as Promise<SeamCard>;
}

function seamDownload(page: Page, templateId: string) {
  return page.evaluate(
    async ({ id, record }) => {
      const seam = (
        window as unknown as {
          __faalShare: { download: (options: unknown) => Promise<unknown> };
        }
      ).__faalShare;
      return (await seam.download({ templateId: id, record })) as unknown;
    },
    { id: templateId, record: PAYLOAD },
  ) as Promise<{ templateId: string; fileName: string; width: number; height: number }>;
}

function expectInsideField(card: SeamCard) {
  expect(card.rects.length).toBeGreaterThan(0);
  for (const rect of card.rects) {
    const where = `${rect.slot} «${rect.text.slice(0, 16)}»`;
    expect(rect.x, `${where} left of the field`).toBeGreaterThanOrEqual(card.field.x - 0.5);
    expect(rect.y, `${where} above the field`).toBeGreaterThanOrEqual(card.field.y - 0.5);
    expect(rect.x + rect.width, `${where} right of the field`).toBeLessThanOrEqual(
      card.field.x + card.field.width + 0.5,
    );
    expect(rect.y + rect.height, `${where} below the field`).toBeLessThanOrEqual(
      card.field.y + card.field.height + 0.5,
    );
  }
}

test('R10: the drawn record becomes a real 1080×1920 PNG in every template', async ({ page }) => {
  await enterReading(page);

  const options = await seamList(page);
  expect(options).toHaveLength(2);

  for (const option of options) {
    await test.step(`${option.id} (${option.label})`, async () => {
      const card = await seamRender(page, option.id);

      // The file name is the drawn number, and only that.
      expect(card.fileName).toBe(`fal-hafez-${RECORD.ghazal.number}.png`);
      expect(card.fileName).toMatch(/^fal-hafez-\d+\.png$/);

      // The PNG's own header, not the canvas's word for it.
      const png = Buffer.from(card.png, 'base64');
      expect(png.subarray(0, 8).equals(PNG_SIGNATURE), 'PNG signature').toBe(true);
      const meta = await sharp(png).metadata();
      expect(meta.format).toBe('png');
      expect(meta.width).toBe(1080);
      expect(meta.height).toBe(1920);
      expect(card.width).toBe(1080);
      expect(card.height).toBe(1920);

      // R10's floor: a real, non-blank image rather than a placeholder.
      expect(png.byteLength).toBeGreaterThanOrEqual(80 * 1024);

      // Drawn with the loaded faces, never a fallback.
      expect(card.fonts).toContain('Vazirmatn 300');
      expect(card.fonts).toContain('Vazirmatn 400');
      expect(card.fonts).toContain('Lalezar 400');

      // All text inside the one field rect.
      expectInsideField(card);

      // The card is the drawn record: the whole matla (both hemistiches, never
      // truncated), one فال sentence, the number, the wordmark and the domain.
      const couplet = RECORD.ghazal.couplets[0];
      const matla = card.rects.filter((rect) => rect.slot === 'matla');
      const squeeze = (value: string) => value.replace(/\s+/g, ' ').trim();
      expect(squeeze(matla.map((rect) => rect.text).join(' '))).toBe(
        squeeze(`${couplet.first} ${couplet.second}`),
      );
      const faal = card.rects.filter((rect) => rect.slot === 'faal');
      const faalText = faal.map((rect) => rect.text).join(' ');
      expect(RECORD.faal.text.startsWith(faalText.replace(/…$/, '').trim())).toBe(true);
      expect(faal.length).toBeLessThanOrEqual(5);
      expect(card.rects.some((rect) => rect.slot === 'number')).toBe(true);
      expect(card.rects.find((rect) => rect.slot === 'number')?.text).toBe(
        `غزل شمارهٔ ${faDigits(RECORD.ghazal.number)}`,
      );
      expect(card.rects.find((rect) => rect.slot === 'domain')?.text).toBe('faal.navidam.ir');
    });
  }
});

test('R11: templates are fetched at runtime, never imported by the build', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await enterReading(page);
  const options = await seamList(page);

  // The list came from the served manifest…
  expect(requests.some((url) => url.endsWith('/app/templates/index.json'))).toBe(true);
  for (const option of options) {
    expect(requests.some((url) => url.endsWith(`/app/templates/${option.id}.json`))).toBe(true);
    expect(option.previewUrl).toContain('/app/templates/');
  }
  expect(options.map((option) => option.label)).toEqual(['کاغذ', 'شب']);

  // …and no template id is baked into the bundle (a static import would be).
  const built = fileURLToPath(new URL('../dist/_astro', import.meta.url));
  const bundle = readdirSync(built)
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(`${built}/${file}`, 'utf8'))
    .join('\n');
  expect(bundle.length).toBeGreaterThan(0);
  for (const option of options) {
    expect(bundle.includes(option.id), `the bundle names ${option.id}`).toBe(false);
  }
});

test('the download is the card, named for the drawn number', async ({ page }) => {
  await enterReading(page);
  const options = await seamList(page);
  const urlBefore = page.url();

  const [download, answer] = await Promise.all([
    page.waitForEvent('download'),
    seamDownload(page, options[0].id),
  ]);

  expect(answer.fileName).toBe(`fal-hafez-${RECORD.ghazal.number}.png`);
  expect(download.suggestedFilename()).toBe(answer.fileName);

  const saved = await download.path();
  expect(saved).not.toBeNull();
  const png = readFileSync(saved!);
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  const meta = await sharp(png).metadata();
  expect(meta.width).toBe(1080);
  expect(meta.height).toBe(1920);

  // Nothing changed in the URL, and nothing was stored (R7's share half).
  expect(page.url()).toBe(urlBefore);
  const storage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
});
