// The manuscript page e2e — U2's module obligation: R8, R9, R20 and R23.
//
// What this spec owns, and why it is a file of its own rather than more of
// `kernel.spec.ts`: the kernel journey asks *what the visitor gets*; this asks
// whether the supplied page is still whole after it has been set in type. The
// frame must show four borders and four corner sprays at every viewport (no
// `cover`, no crop, no stretch), the field must sit inside the still's measured
// ornament-free rectangle, and no glyph may be laid out where the ornament is.
//
// The field is a scroll region, so text below the fold is laid out *outside* the
// visible rect and clipped by the browser — that clipping is the mechanism that
// keeps text off the ornament, which is why the sweep below checks the field's
// rect against the measured paper, then walks every text node at every scroll
// offset and fails on any horizontal spill. The vertical ends are asserted
// directly: the running head is inside at rest, the last couplet and
// «ساخت تصویر» are inside once the field has been scrolled (or paged by the
// keyboard) to its foot.
//
// The draw is pinned to the longest fixture record through the adapter's only
// input, `Math.random`, so the measurements are deterministic and describe the
// worst case the corpus can produce (13 couplets). `client/test/fixtures/
// stress.json` is deliberately not reachable from app code — its own generator
// contract says "never imported by app code" — so R8's 25-couplet ideal is
// asserted against the corpus maximum instead of an injected record.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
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
) as { records: FixtureRecord[] };

const LONGEST_INDEX = snapshot.records.reduce(
  (best, record, index) =>
    record.ghazal.couplets.length > snapshot.records[best].ghazal.couplets.length ? index : best,
  0,
);
const LONGEST = snapshot.records[LONGEST_INDEX];

/** The still's own ratio — 1280×2276 recompressed from a 9:16 sheet. */
const PAGE_RATIO = 0.5625;
/** The field's rect as a percentage of the page box (PLAN § 4, Screen C). */
const FIELD = { x0: 25.5, x1: 77.5, y0: 23, y1: 78.5 };
/** The rectangle measured on the still itself (DESIGN.md § The page surface). */
const MEASURED = { x0: 25.8, x1: 77.4, y0: 23.2, y1: 78.6 };
/** R23's tolerance: half a percent of the page box in either direction. */
const TOLERANCE = 0.5;

const VIEWPORTS = [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
  { width: 844, height: 390 },
];

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const HINT = 'برای خواندن، درون صفحه بکشید';
const PORTRAIT = 'برای خواندن، گوشی را عمودی بگیرید';
const SHARE = 'ساخت تصویر';

/**
 * Enter the reading state through the skip path, with the draw pinned to the
 * longest fixture, and wait until the still has decoded and the text is set.
 */
async function enterReading(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.addInitScript(
    ({ index, count }) => {
      // The fixtures adapter picks `pool[Math.floor(Math.random() * pool.length)]`.
      Math.random = () => (index + 0.5) / count;
    },
    { index: LONGEST_INDEX, count: snapshot.records.length },
  );

  await page.goto('/app/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();

  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();
  await page.locator('.page__still').evaluate((still) => (still as HTMLImageElement).decode());
  await expect(page.locator('.couplet')).toHaveCount(LONGEST.ghazal.couplets.length);
  return field;
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const pageBox = document.querySelector('.page') as HTMLElement;
    const still = document.querySelector('.page__still') as HTMLImageElement;
    const field = document.querySelector('.page__field') as HTMLElement;
    const documentElement = document.documentElement;

    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      doc: {
        scrollWidth: documentElement.scrollWidth,
        clientWidth: documentElement.clientWidth,
        scrollHeight: documentElement.scrollHeight,
        clientHeight: documentElement.clientHeight,
      },
      page: box(pageBox),
      still: {
        ...box(still),
        naturalWidth: still.naturalWidth,
        naturalHeight: still.naturalHeight,
        complete: still.complete,
        objectFit: getComputedStyle(still).objectFit,
      },
      field: {
        ...box(field),
        scrollWidth: field.scrollWidth,
        clientWidth: field.clientWidth,
        scrollHeight: field.scrollHeight,
        clientHeight: field.clientHeight,
        overflowY: getComputedStyle(field).overflowY,
        overscrollBehaviorY: getComputedStyle(field).overscrollBehaviorY,
      },
      couplets: [...document.querySelectorAll('.couplet')].map((couplet) => ({
        scrollWidth: couplet.scrollWidth,
        clientWidth: couplet.clientWidth,
      })),
    };
  });
}

/**
 * Walk every text node inside the field at every scroll offset and report any
 * rect that leaves the field's rect horizontally. Rect coordinates are viewport
 * ones, so a text node scrolled out of view still answers for its own column.
 */
async function sweepText(page: Page) {
  return page.evaluate(() => {
    const field = document.querySelector('.page__field') as HTMLElement;
    const fieldRect = field.getBoundingClientRect();
    const max = field.scrollHeight - field.clientHeight;
    const step = Math.max(64, Math.round(field.clientHeight * 0.7));
    const offsets = [0];
    for (let offset = step; offset < max; offset += step) offsets.push(offset);
    if (max > 0) offsets.push(max);

    const spilled: { offset: number; left: number; right: number; text: string }[] = [];
    let counted = 0;

    for (const offset of offsets) {
      field.scrollTop = offset;
      const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const value = (node.nodeValue ?? '').trim();
        if (!value) continue;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.width === 0 || rect.height === 0) continue;
          counted += 1;
          if (rect.left < fieldRect.left - 1 || rect.right > fieldRect.right + 1) {
            spilled.push({
              offset: field.scrollTop,
              left: rect.left - fieldRect.left,
              right: rect.right - fieldRect.right,
              text: value.slice(0, 24),
            });
          }
        }
      }
    }

    field.scrollTop = 0;
    return { spilled, counted, offsets, field: { left: fieldRect.left, right: fieldRect.right } };
  });
}

/** Is the element's box inside the field's box, at the current scroll offset? */
async function insideField(page: Page, selector: string) {
  return page.evaluate((target) => {
    const field = document.querySelector('.page__field')!.getBoundingClientRect();
    const element = document.querySelector(target)!.getBoundingClientRect();
    return {
      top: element.top >= field.top - 1,
      bottom: element.bottom <= field.bottom + 1,
      left: element.left >= field.left - 1,
      right: element.right <= field.right + 1,
    };
  }, selector);
}

/**
 * Scroll the element's own scroll container (the field) until the element is
 * inside it. At the field's foot the فال and the foot themselves fill the last
 * viewport, so "the reader can reach it" is asserted one element at a time.
 */
async function bringIntoField(page: Page, selector: string) {
  await page.evaluate((target) => {
    document.querySelector(target)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, selector);
}

test('R23/R20/R9: the still stays whole and the poem stays on the paper', async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await test.step(`${viewport.width}×${viewport.height}`, async () => {
      await enterReading(page, viewport);
      const metrics = await measure(page);
      const { page: pageBox, still, field } = metrics;

      // R23 — the still is the page, whole: its own ratio, never cropped,
      // stretched or tiled, so all four borders and corner sprays are on
      // screen. The image box and the page box are the same box.
      const renderedRatio = still.width / still.height;
      const naturalRatio = still.naturalWidth / still.naturalHeight;
      expect(still.complete, 'the still has loaded').toBe(true);
      expect(Math.abs(naturalRatio - PAGE_RATIO) / PAGE_RATIO).toBeLessThan(0.005);
      expect(Math.abs(renderedRatio - PAGE_RATIO) / PAGE_RATIO).toBeLessThan(0.005);
      expect(Math.abs(renderedRatio - naturalRatio) / naturalRatio, 'not stretched').toBeLessThan(
        0.005,
      );
      expect(still.objectFit, 'no cover').not.toBe('cover');
      expect(Math.abs(still.left - pageBox.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(still.top - pageBox.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(still.width - pageBox.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(still.height - pageBox.height), 'not clipped').toBeLessThanOrEqual(1);
      expect(pageBox.width, 'width ≤ viewport').toBeLessThanOrEqual(metrics.viewport.width + 0.5);

      // No horizontal document scroll anywhere (R23).
      expect(metrics.doc.scrollWidth).toBeLessThanOrEqual(metrics.doc.clientWidth + 1);

      // The field is its own scroll region and cannot paint outside itself.
      expect(field.overflowY).toBe('auto');
      expect(field.overscrollBehaviorY).toBe('contain');

      // R20 — the field is the prescribed rectangle inside the measured
      // ornament-free rectangle, in percentages of the page box.
      const percent = {
        x0: ((field.left - pageBox.left) / pageBox.width) * 100,
        x1: ((field.right - pageBox.left) / pageBox.width) * 100,
        y0: ((field.top - pageBox.top) / pageBox.height) * 100,
        y1: ((field.bottom - pageBox.top) / pageBox.height) * 100,
      };
      expect(percent.x0).toBeGreaterThanOrEqual(FIELD.x0 - TOLERANCE);
      expect(percent.x1).toBeLessThanOrEqual(FIELD.x1 + TOLERANCE);
      expect(percent.y0).toBeGreaterThanOrEqual(FIELD.y0 - TOLERANCE);
      expect(percent.y1).toBeLessThanOrEqual(FIELD.y1 + TOLERANCE);
      expect(percent.x0).toBeGreaterThanOrEqual(MEASURED.x0 - TOLERANCE);
      expect(percent.x1).toBeLessThanOrEqual(MEASURED.x1 + TOLERANCE);
      expect(percent.y0).toBeGreaterThanOrEqual(MEASURED.y0 - TOLERANCE);
      expect(percent.y1).toBeLessThanOrEqual(MEASURED.y1 + TOLERANCE);

      // R20 — no text rect leaves the field sideways, at any scroll offset.
      const sweep = await sweepText(page);
      expect(sweep.counted, 'the sweep saw the text').toBeGreaterThan(0);
      expect(sweep.spilled, 'text horizontally outside the field').toEqual([]);

      // …and the two vertical ends sit inside: the head at rest, the tail when
      // it is brought to the field's foot (the field clips what lies between).
      await page.evaluate(() => {
        (document.querySelector('.page__field') as HTMLElement).scrollTop = 0;
      });
      expect(await insideField(page, '.page__head')).toEqual({
        top: true,
        bottom: true,
        left: true,
        right: true,
      });
      for (const selector of ['.couplet:last-of-type', '.page__control--primary']) {
        await bringIntoField(page, selector);
        expect(await insideField(page, selector), selector).toEqual({
          top: true,
          bottom: true,
          left: true,
          right: true,
        });
      }

      if (viewport.width === 320) {
        // R9 — nothing is clipped or spilled at the narrowest phone.
        expect(field.scrollWidth, 'the field does not scroll sideways').toBe(field.clientWidth);
        for (const couplet of metrics.couplets) {
          expect(couplet.scrollWidth).toBe(couplet.clientWidth);
        }
        const type = await page.evaluate(() => {
          const read = (selector: string) => {
            const style = getComputedStyle(document.querySelector(selector) as Element);
            const size = Number.parseFloat(style.fontSize);
            return { size, line: Number.parseFloat(style.lineHeight) / size };
          };
          return { couplet: read('.couplet'), faal: read('.page__faal-text') };
        });
        expect(type.couplet.size).toBeGreaterThanOrEqual(16);
        expect(type.couplet.line).toBeGreaterThanOrEqual(1.7);
        expect(type.faal.size).toBeGreaterThanOrEqual(16);
        expect(type.faal.line).toBeGreaterThanOrEqual(1.7);
      }

      if (viewport.width <= 400 && viewport.height > viewport.width) {
        // A portrait phone puts the whole page in one viewport.
        expect(metrics.doc.scrollHeight).toBeLessThanOrEqual(metrics.doc.clientHeight + 1);
      }
    });
  }
});

test('R8: a full ghazal scrolls inside the field to its foot', async ({ page }) => {
  const field = await enterReading(page, { width: 360, height: 740 });

  // The field, not the document, is what scrolls (and the page never moves).
  const geometry = await page.evaluate(() => {
    const field = document.querySelector('.page__field') as HTMLElement;
    return {
      overflow: field.scrollHeight - field.clientHeight,
      docOverflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    };
  });
  expect(geometry.overflow, 'the poem needs more than the field holds').toBeGreaterThan(0);
  expect(geometry.docOverflow, 'the document does not scroll on a portrait phone').toBeLessThanOrEqual(
    1,
  );

  // The overflow hint is present at rest and removed on the first scroll.
  await expect(page.getByText(HINT)).toBeVisible();
  await field.evaluate((element) => {
    element.scrollTop = 60;
  });
  await expect(page.getByText(HINT)).toHaveCount(0);

  // Keyboard reaches the field and pages it to the end of the ghazal.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__field');
  await page.keyboard.press('End');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const element = document.querySelector('.page__field') as HTMLElement;
        return element.scrollTop > 0 && element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
      }),
    )
    .toBe(true);

  expect(await insideField(page, '.page__control--primary')).toEqual({
    top: true,
    bottom: true,
    left: true,
    right: true,
  });
  await bringIntoField(page, '.couplet:last-of-type');
  expect(await insideField(page, '.couplet:last-of-type')).toEqual({
    top: true,
    bottom: true,
    left: true,
    right: true,
  });
  await expect(page.getByRole('button', { name: SHARE })).toBeVisible();
});

test('the field and both controls show a paper focus ring', async ({ page }) => {
  await enterReading(page, { width: 390, height: 844 });
  // `--gold-paper` is #725019.
  const RING = 'rgb(114, 80, 25)';

  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__field');
  expect(
    await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.page__field') as Element);
      return { width: style.outlineWidth, color: style.outlineColor, style: style.outlineStyle };
    }),
  ).toEqual({ width: '2px', color: RING, style: 'solid' });

  // Tab leaves the field (R15) and walks the foot's controls.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__attribution');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__control');
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.page__control:focus') as Element).outlineColor,
    ),
  ).toBe(RING);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe(
    'page__control page__control--primary',
  );
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector('.page__control--primary:focus') as Element)
          .outlineColor,
    ),
  ).toBe(RING);
});

test('a narrow landscape field asks for portrait and still renders the poem', async ({ page }) => {
  await enterReading(page, { width: 430, height: 390 });
  // 52 % of 430 px is 223 px of column — under the 240 px threshold.
  await expect(page.getByText(PORTRAIT)).toBeVisible();
  await expect(page.locator('.couplet')).toHaveCount(LONGEST.ghazal.couplets.length);

  // Portrait keeps the calm line out of the way.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText(PORTRAIT)).toBeHidden();
});
