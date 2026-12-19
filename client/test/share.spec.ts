// The share composer e2e — R10, R11, all 6 templates, 3 content modes, and
// automatic multi-slide export.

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
  mode: 'poetry' | 'both' | 'faal';
  slideIndex: number;
  slideCount: number;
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

const stressRecord = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/stress.json', import.meta.url)), 'utf8'),
) as { schema: number; corpus: string } & FixtureRecord;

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
const PAYLOAD = { schema: snapshot.schema, corpus: snapshot.corpus, ...RECORD };

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const faDigits = (value: number) => String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const squeeze = (value: string) => value.replace(/\s+/g, ' ').trim();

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

function seamRenderAll(
  page: Page,
  templateId: string,
  mode: 'poetry' | 'both' | 'faal',
  record: unknown = PAYLOAD,
) {
  return page.evaluate(
    async ({ id, m, rec }) => {
      const seam = (
        window as unknown as {
          __faalShare: { renderAll: (options: unknown) => Promise<unknown> };
        }
      ).__faalShare;
      return (await seam.renderAll({ templateId: id, mode: m, record: rec })) as unknown;
    },
    { id: templateId, m: mode, rec: record },
  ) as Promise<SeamCard[]>;
}

function seamDownload(page: Page, templateId: string, mode: 'poetry' | 'both' | 'faal' = 'poetry') {
  return page.evaluate(
    async ({ id, m, record }) => {
      const seam = (
        window as unknown as {
          __faalShare: { download: (options: unknown) => Promise<unknown> };
        }
      ).__faalShare;
      return (await seam.download({ templateId: id, mode: m, record })) as unknown;
    },
    { id: templateId, m: mode, record: PAYLOAD },
  ) as Promise<{ templateId: string; fileName: string; width: number; height: number }>;
}

function expectInsideField(card: SeamCard) {
  expect(card.rects.length).toBeGreaterThan(0);
  for (const rect of card.rects) {
    const where = `${card.templateId}/${card.mode}#${card.slideIndex} ${rect.slot} «${rect.text.slice(0, 16)}»`;
    expect(rect.x, `${where} left of the field`).toBeGreaterThanOrEqual(card.field.x - 1);
    expect(rect.y, `${where} above the field`).toBeGreaterThanOrEqual(card.field.y - 1);
    expect(rect.x + rect.width, `${where} right of the field`).toBeLessThanOrEqual(
      card.field.x + card.field.width + 1,
    );
    expect(rect.y + rect.height, `${where} below the field`).toBeLessThanOrEqual(
      card.field.y + card.field.height + 1,
    );
  }
}

test('R10: all 6 templates render exact 1080×1920 PNGs across all 3 content modes', async ({
  page,
}) => {
  await enterReading(page);

  const options = await seamList(page);
  expect(options).toHaveLength(6);

  const originalPoem = squeeze(
    RECORD.ghazal.couplets.map((c) => `${c.first} ${c.second}`).join(' '),
  );
  const originalFaal = squeeze(RECORD.faal.text);

  for (const option of options) {
    for (const mode of ['poetry', 'both', 'faal'] as const) {
      await test.step(`${option.id} (${option.label}) — ${mode}`, async () => {
        const slides = await seamRenderAll(page, option.id, mode);
        expect(slides).toHaveLength(1);

        const card = slides[0];
        const png = Buffer.from(card.png, 'base64');
        expect(png.subarray(0, 8).equals(PNG_SIGNATURE), 'PNG signature').toBe(true);
        const meta = await sharp(png).metadata();
        expect(meta.format).toBe('png');
        expect(meta.width).toBe(1080);
        expect(meta.height).toBe(1920);
        expect(card.width).toBe(1080);
        expect(card.height).toBe(1920);
        expect(png.byteLength).toBeGreaterThanOrEqual(80 * 1024);
        expectInsideField(card);

        // No footer texts on exported images.
        expect(card.rects.some((r) => r.slot === 'wordmark')).toBe(false);
        expect(card.rects.some((r) => r.slot === 'domain')).toBe(false);

        if (mode !== 'faal') {
          const renderedPoem = squeeze(
            card.rects.filter((r) => r.slot === 'matla').map((r) => r.text).join(' '),
          );
          expect(renderedPoem).toBe(originalPoem);
        }

        if (mode !== 'poetry') {
          const renderedFaal = squeeze(
            card.rects.filter((r) => r.slot === 'faal').map((r) => r.text).join(' '),
          );
          expect(renderedFaal).toBe(originalFaal);
        }
      });
    }
  }
});

test('even the 25-couplet stress record exports as ONE single image', async ({ page }) => {
  await enterReading(page);
  for (const mode of ['poetry', 'both'] as const) {
    const slides = await seamRenderAll(page, 'heritage', mode, stressRecord);
    expect(slides).toHaveLength(1);

    const card = slides[0];
    expect(card.width).toBe(1080);
    expect(card.height).toBe(1920);
    expectInsideField(card);
    expect(card.rects.some((r) => r.slot === 'wordmark')).toBe(false);
    expect(card.rects.some((r) => r.slot === 'domain')).toBe(false);

    const renderedPoem = squeeze(
      card.rects.filter((r) => r.slot === 'matla').map((r) => r.text).join(' '),
    );
    const originalPoem = squeeze(
      stressRecord.ghazal.couplets.map((c) => `${c.first} ${c.second}`).join(' '),
    );
    expect(renderedPoem).toBe(originalPoem);

    if (mode === 'both') {
      const renderedFaal = squeeze(
        card.rects.filter((r) => r.slot === 'faal').map((r) => r.text).join(' '),
      );
      expect(renderedFaal).toBe(squeeze(stressRecord.faal.text));
    }
  }
});

test('R11: templates are fetched at runtime, never imported by the build', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await enterReading(page);
  const options = await seamList(page);

  expect(requests.some((url) => url.endsWith('/app/templates/index.json'))).toBe(true);
  for (const option of options) {
    expect(requests.some((url) => url.endsWith(`/app/templates/${option.id}.json`))).toBe(true);
    expect(option.previewUrl).toContain('/app/templates/');
  }
  expect(options.map((option) => option.label)).toEqual([
    'میراث',
    'نیمه‌شب',
    'مدرن',
    'آسمانی',
    'باغ سرو',
    'باغ گل',
  ]);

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
    seamDownload(page, options[0].id, 'poetry'),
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

  expect(page.url()).toBe(urlBefore);
  const storage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
});
