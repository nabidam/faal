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
// R8's 25-couplet record is `client/test/fixtures/stress.json`, which app code
// never imports ("never imported by app code" in its generator contract). The
// spec injects that one record through the documented `window.__faalDraw` seam
// (`src/corpus/fixtures.ts`), so the 25-couplet field sweep measures the
// worst case R8/R20 ask for rather than the corpus's 13-couplet maximum.
// R9's second half — "glyphs joined" — is the screenshot comparison at the end
// of this file: committed baselines at 320 and 390 px, 0.2 % pixel tolerance.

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

interface StressRecord {
  schema: number;
  corpus: string;
  ghazal: {
    number: number;
    title: string | null;
    metre: string;
    couplets: { first: string; second: string }[];
    attribution: { edition: string; url: string };
  };
  faal: { text: string; source: 'recovered' | 'authored'; reviewed: string };
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { records: FixtureRecord[] };

/** The 25-couplet layout record, injected through the adapter's test seam. */
const STRESS = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/stress.json', import.meta.url)), 'utf8'),
) as StressRecord;

const LONGEST_INDEX = snapshot.records.reduce(
  (best, record, index) =>
    record.ghazal.couplets.length > snapshot.records[best].ghazal.couplets.length ? index : best,
  0,
);
const LONGEST = snapshot.records[LONGEST_INDEX];

/** The still's own ratio — 1280×2276 recompressed from a 9:16 sheet. */
const PAGE_RATIO = 0.5625;
/** The body field's rect as a percentage of the page box (PLAN § 4, Screen C). */
const FIELD = { x0: 4.5, x1: 95.5, y0: 24.5, y1: 77.5 };
/** The rectangle sampled on the still itself: the clear band between the four
 *  corner sprays (row-by-row scan, x 3–97 %, y 24–78 %). */
const MEASURED = { x0: 3, x1: 97, y0: 24, y1: 78 };
/** The running head's own clear gap between the two top sprays. */
const FOLIO = { x0: 24, x1: 76, y0: 8.5, y1: 23 };
const FOLIO_MEASURED = { x0: 19.8, x1: 77, y0: 8, y1: 24 };
/** The colophon: the fixed foot in the clear band above the bottom sprays. At
 *  320 the meta row and the control row stack, so the box runs to 87.2 % of the
 *  page; the visible type stays centred and clear of the sprays that pinch in
 *  below 88 %. */
const FOOT = { x0: 16, x1: 84, y0: 80, y1: 87.5 };
const FOOT_MEASURED = { x0: 14, x1: 86, y0: 79.5, y1: 88 };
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
const SHARE = 'ساخت تصویر فال';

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

  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();

  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();
  await page.locator('.page__still').evaluate((still) => (still as HTMLImageElement).decode());
  await expect(page.locator('.couplet')).toHaveCount(LONGEST.ghazal.couplets.length);
  // The reveal fits the poem to its page while it settles; every measurement
  // below must read the settled layout, not a frame of the fit.
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
  return field;
}

/**
 * Enter the reading state with the 25-couplet layout record injected through the
 * documented adapter seam. The record is the stress fixture's single payload,
 * validated exactly like a real draw (`{ ok: {schema, corpus, ghazal, faal} }`).
 */
async function enterStressReading(
  page: Page,
  viewport: { width: number; height: number },
  record: StressRecord = STRESS,
) {
  await page.setViewportSize(viewport);
  await page.addInitScript((payload) => {
    (window as unknown as { __faalDraw: () => unknown }).__faalDraw = () => ({ ok: payload });
  }, record);

  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();

  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();
  await page.locator('.page__still').evaluate((still) => (still as HTMLImageElement).decode());
  await expect(page.locator('.couplet')).toHaveCount(record.ghazal.couplets.length);
  // The reveal fits the poem to the page while it settles; measuring (or
  // asserting the scroll hint) before that lands races the layout and made
  // this spec flake on every viewport.
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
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
    const folio = document.querySelector('.page__folio') as HTMLElement;
    const head = document.querySelector('.page__head') as HTMLElement;
    const foot = document.querySelector('.page__foot') as HTMLElement;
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
      folio: { ...box(folio), head: box(head) },
      foot: box(foot),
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

      // R20 — the running head uses its own measured clear gap between the
      // two top sprays, and its box stays inside that gap.
      const folioPercent = {
        x0: ((metrics.folio.left - pageBox.left) / pageBox.width) * 100,
        x1: ((metrics.folio.right - pageBox.left) / pageBox.width) * 100,
        y0: ((metrics.folio.top - pageBox.top) / pageBox.height) * 100,
        y1: ((metrics.folio.bottom - pageBox.top) / pageBox.height) * 100,
      };
      expect(folioPercent.x0).toBeGreaterThanOrEqual(FOLIO.x0 - TOLERANCE);
      expect(folioPercent.x1).toBeLessThanOrEqual(FOLIO.x1 + TOLERANCE);
      expect(folioPercent.y0).toBeGreaterThanOrEqual(FOLIO.y0 - TOLERANCE);
      expect(folioPercent.y1).toBeLessThanOrEqual(FOLIO.y1 + TOLERANCE);
      expect(folioPercent.x0).toBeGreaterThanOrEqual(FOLIO_MEASURED.x0 - TOLERANCE);
      expect(folioPercent.x1).toBeLessThanOrEqual(FOLIO_MEASURED.x1 + TOLERANCE);
      expect(folioPercent.y0).toBeGreaterThanOrEqual(FOLIO_MEASURED.y0 - TOLERANCE);
      expect(folioPercent.y1).toBeLessThanOrEqual(FOLIO_MEASURED.y1 + TOLERANCE);
      expect(metrics.folio.head.top).toBeGreaterThanOrEqual(metrics.folio.top - 1);
      expect(metrics.folio.head.bottom).toBeLessThanOrEqual(metrics.folio.bottom + 1);
      expect(metrics.folio.head.left).toBeGreaterThanOrEqual(metrics.folio.left - 1);
      expect(metrics.folio.head.right).toBeLessThanOrEqual(metrics.folio.right + 1);

      // R20 — the fixed colophon uses the clear band above the bottom sprays.
      const footPercent = {
        x0: ((metrics.foot.left - pageBox.left) / pageBox.width) * 100,
        x1: ((metrics.foot.right - pageBox.left) / pageBox.width) * 100,
        y0: ((metrics.foot.top - pageBox.top) / pageBox.height) * 100,
        y1: ((metrics.foot.bottom - pageBox.top) / pageBox.height) * 100,
      };
      expect(footPercent.x0).toBeGreaterThanOrEqual(FOOT.x0 - TOLERANCE);
      expect(footPercent.x1).toBeLessThanOrEqual(FOOT.x1 + TOLERANCE);
      expect(footPercent.y0).toBeGreaterThanOrEqual(FOOT.y0 - TOLERANCE);
      expect(footPercent.y1).toBeLessThanOrEqual(FOOT.y1 + TOLERANCE);
      expect(footPercent.x0).toBeGreaterThanOrEqual(FOOT_MEASURED.x0 - TOLERANCE);
      expect(footPercent.x1).toBeLessThanOrEqual(FOOT_MEASURED.x1 + TOLERANCE);
      expect(footPercent.y0).toBeGreaterThanOrEqual(FOOT_MEASURED.y0 - TOLERANCE);
      expect(footPercent.y1).toBeLessThanOrEqual(FOOT_MEASURED.y1 + TOLERANCE);

      // The head has no rule under it any more (the owner asked for the
      // underline to go): no border, no padding that would paint one.
      const headStyle = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.page__head') as Element);
        return {
          border: style.borderBlockEndStyle,
          padding: Number.parseFloat(style.paddingBlockEnd),
        };
      });
      expect(headStyle.border).toBe('none');
      expect(headStyle.padding).toBe(0);

      // R20 — no text rect leaves the field sideways, at any scroll offset.
      const sweep = await sweepText(page);
      expect(sweep.counted, 'the sweep saw the text').toBeGreaterThan(0);
      expect(sweep.spilled, 'text horizontally outside the field').toEqual([]);

      // …and the poem's own ends sit inside: every corpus ghazal fits the band,
      // so the last bayt is inside the field at rest, and the fixed colophon is
      // inside the page box, above the bottom sprays.
      await page.evaluate(() => {
        (document.querySelector('.page__field') as HTMLElement).scrollTop = 0;
      });
      expect(await insideField(page, '.couplet:last-of-type')).toEqual({
        top: true,
        bottom: true,
        left: true,
        right: true,
      });
      const footInsidePage = await page.evaluate(() => {
        const pageBox = document.querySelector('.page')!.getBoundingClientRect();
        const foot = document.querySelector('.page__foot')!.getBoundingClientRect();
        return {
          top: foot.top >= pageBox.top - 1,
          bottom: foot.bottom <= pageBox.bottom + 1,
          left: foot.left >= pageBox.left - 1,
          right: foot.right <= pageBox.right + 1,
        };
      });
      expect(footInsidePage).toEqual({ top: true, bottom: true, left: true, right: true });
      // On the five named viewports the sheet can be taller than a short
      // landscape window; the colophon is on the sheet, and the page scrolls
      // to it rather than the field carrying it. The ghazal page's foot carries
      // one control, the way to its interpretation.
      await page.locator('.page__foot').scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: 'تعبیر غزل' })).toBeInViewport();
      await expect(page.getByRole('button', { name: SHARE })).toBeInViewport();

      if (viewport.width === 320) {
        // R9 — nothing is clipped or spilled at the narrowest phone.
        expect(field.scrollWidth, 'the field does not scroll sideways').toBe(field.clientWidth);
        for (const couplet of metrics.couplets) {
          expect(couplet.scrollWidth).toBe(couplet.clientWidth);
        }
        // R8 as it stands after the owner's 2026-12-19 decisions: each page is
        // fitted to its own widest bayt, between the 8 px floor and the 16 px
        // reading size (9.1–14.3 px across the corpus at 320), with 1.6
        // leading, and both hemistiches unwrapped so a bayt is one printed
        // line. The فال page's floor is its own reading size, asserted there.
        const type = await page.evaluate(() => {
          const style = getComputedStyle(document.querySelector('.couplet') as Element);
          const size = Number.parseFloat(style.fontSize);
          return { size, line: Number.parseFloat(style.lineHeight) / size };
        });
        expect(type.size).toBeGreaterThanOrEqual(8);
        expect(type.line).toBeGreaterThanOrEqual(1.59);
        const wrapping = await page.evaluate(() =>
          [...document.querySelectorAll('.couplet__line')].map(
            (element) => getComputedStyle(element).whiteSpace,
          ),
        );
        expect(new Set(wrapping), 'a hemistich never wraps').toEqual(new Set(['nowrap']));
      }

      if (viewport.width <= 400 && viewport.height > viewport.width) {
        // A portrait phone puts the whole page in one viewport.
        expect(metrics.doc.scrollHeight).toBeLessThanOrEqual(metrics.doc.clientHeight + 1);
      }
    });
  }
});

test('R8/R20: the 25-couplet stress record stays inside the field at every viewport', async ({
  page,
}) => {
  const couplets = STRESS.ghazal.couplets.length;
  expect(couplets, 'the stress record is the 25-couplet case').toBe(25);

  // R20 names all five viewports, so the worst-case record is run through all
  // five — not just the phone the rest of the sweep happens to use.
  for (const viewport of VIEWPORTS) {
    await test.step(`${viewport.width}×${viewport.height}`, async () => {
      const field = await enterStressReading(page, viewport);

      // A fitted page may hold the whole record, or scroll it inside the
      // field. Both are the field's business: neither may spill sideways, and
      // on a phone the document never scrolls.
      const geometry = await measure(page);
      const over = geometry.field.scrollHeight - geometry.field.clientHeight;
      // A few pixels of slack, the same threshold the component uses for its
      // hint: sub-pixel line boxes are not a scroll affordance.
      const scrolls = over > 4;
      expect(over, 'the field holds or scrolls the poem').toBeGreaterThanOrEqual(-1);
      if (scrolls && viewport.width <= 400 && viewport.height > viewport.width) {
        expect(
          geometry.doc.scrollHeight - geometry.doc.clientHeight,
          'the document does not scroll on a phone',
        ).toBeLessThanOrEqual(1);
      }
      expect(geometry.doc.scrollWidth, 'no horizontal document scroll').toBeLessThanOrEqual(
        geometry.doc.clientWidth + 1,
      );
      expect(geometry.field.scrollWidth, 'the field does not scroll sideways').toBe(
        geometry.field.clientWidth,
      );

      // R8's body: the poem's own type floor — 8 px, the hard floor the
      // stress record reaches on the narrowest page — and 1.6 leading.
      const type = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.couplet') as Element);
        const size = Number.parseFloat(style.fontSize);
        return { size, line: Number.parseFloat(style.lineHeight) / size };
      });
      expect(type.size, 'couplet body').toBeGreaterThanOrEqual(8);
      expect(type.line, 'couplet leading').toBeGreaterThanOrEqual(1.59);

      // R20 — every text rect stays inside the field's columns at every offset.
      const sweep = await sweepText(page);
      expect(sweep.counted, 'the sweep saw all 25 couplets').toBeGreaterThanOrEqual(couplets * 2);
      expect(sweep.spilled, 'text horizontally outside the field').toEqual([]);

      if (scrolls) {
        // The scroll case: the hint is present at rest and removed on the first
        // scroll, and the field reaches its last couplet.
        await expect(page.getByText(HINT)).toBeVisible();
        await page.evaluate(() => {
          (document.querySelector('.page__field') as HTMLElement).scrollTop = 60;
        });
        await expect(page.getByText(HINT)).toHaveCount(0);

        await bringIntoField(page, '.couplet:last-of-type');
        expect(await insideField(page, '.couplet:last-of-type')).toEqual({
          top: true,
          bottom: true,
          left: true,
          right: true,
        });
      } else {
        // The fitted case: the whole record is on the page, no hint, and the
        // last bayt is inside the field at rest.
        await expect(page.getByText(HINT)).toHaveCount(0);
        expect(await insideField(page, '.couplet:last-of-type')).toEqual({
          top: true,
          bottom: true,
          left: true,
          right: true,
        });
      }

      // The colophon is fixed outside the field, in the clear band above the
      // bottom sprays, so it never scrolls away with the poem: on a short
      // landscape window the page itself scrolls enough to bring it to the
      // viewport.
      await page.locator('.page__foot').scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: 'تعبیر غزل' })).toBeInViewport();

      // Keyboard reaches the field and pages it to the end of the ghazal.
      // The field is the only reachable node in the reading state until the
      // foot's own reveal settles (it is `inert` before that). (Keyboard
      // reachability of the field itself is R15's own journey in
      // keyboard.spec.ts.)
      if (scrolls) {
        await field.evaluate((element) => {
          (element as HTMLElement).scrollTop = 0;
        });
        await field.focus();
        expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__field');
        await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
          timeout: 10_000,
        });
        await page.keyboard.press('End');
        await expect
          .poll(() =>
            page.evaluate(() => {
              const element = document.querySelector('.page__field') as HTMLElement;
              return (
                element.scrollTop > 0 &&
                element.scrollTop + element.clientHeight >= element.scrollHeight - 1
              );
            }),
          )
          .toBe(true);
      }
    });
  }
});

test('the field and both controls show a paper focus ring', async ({ page }) => {
  await enterReading(page, { width: 390, height: 844 });
  // The foot is `inert` (not a Tab stop, not pressable) until the reveal
  // settles (R15).
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
  // `--gold-paper` is #68480f.
  const RING = 'rgb(104, 72, 15)';

  // The field is a Tab stop only while it actually scrolls (critique F20); a
  // record that fits is focused here to read its ring, then Tab moves on. The
  // arrow key is what tells the browser the focus came from the keyboard, so
  // `:focus-visible` paints the ring on a script-focused region.
  const field = page.locator('.page__field');
  await field.focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__field');
  expect(
    await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.page__field') as Element);
      return { width: style.outlineWidth, color: style.outlineColor, style: style.outlineStyle };
    }),
  ).toEqual({ width: '2px', color: RING, style: 'solid' });

  // Tab leaves the field and lands on the ghazal page's controls:
  // «تعبیر غزل», the icon-only play button, then «ساخت تصویر».
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__control');
  await expect(page.getByRole('button', { name: 'تعبیر غزل' })).toBeFocused();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.page__control:focus') as Element).outlineColor,
    ),
  ).toBe(RING);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe(
    'page__control page__control--audio',
  );
  await expect(page.getByRole('button', { name: /پخش صوت غزل/ })).toBeFocused();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.page__control:focus') as Element).outlineColor,
    ),
  ).toBe(RING);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe(
    'page__control page__control--primary page__control--export',
  );
  await expect(page.getByRole('button', { name: SHARE })).toBeFocused();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.page__control:focus') as Element).outlineColor,
    ),
  ).toBe(RING);
  // Shift+Tab walks back through the play button to «تعبیر غزل». A record that
  // fits leaves the field out of the chain, so that is where the walk ends.
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe(
    'page__control page__control--audio',
  );
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('page__control');
  expect(await field.getAttribute('tabindex'), 'a fitting field is not a stop').toBe('-1');
});

test('R15: the reveal gate leaves no invisible stop on the Tab path', async ({ page }) => {
  // The still is held for 1.5 s so the gate is open long enough to Tab through
  // the state the reviewer found: the foot is painted nowhere yet.
  await page.route('**/page-still.jpg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();

  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'preparing');

  // The foot — the ghazal page's one control — is inert, not merely
  // transparent: it is out of the tab order and a programmatic focus cannot
  // land on it.
  const gate = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.page__control')].map(
      (element) => {
        const selector = element.className;
        const style = getComputedStyle(element);
      // Opacity does not inherit: an ancestor's 0 hides the child just as
      // surely, so the effective value is the smallest on the chain.
        let node: HTMLElement | null = element;
        let opacity = 1;
        while (node && !node.classList.contains('reading')) {
          opacity = Math.min(opacity, Number.parseFloat(getComputedStyle(node).opacity));
          node = node.parentElement;
        }
        element.focus();
        return {
          selector,
          inert: element.closest('[inert]') !== null,
          visibility: style.visibility,
          opacity,
          focused: document.activeElement === element,
        };
      },
    ),
  );
  for (const stop of gate) {
    expect(stop.inert, `${stop.selector} is inert while unseen`).toBe(true);
    expect(stop.visibility, `${stop.selector} is not hidden by visibility`).toBe('visible');
    expect(stop.opacity, `${stop.selector} is painted nowhere`).toBe(0);
    expect(stop.focused, `${stop.selector} cannot take focus`).toBe(false);
  }

  // The only reachable node in the reading state is the field — when it is a
  // scroll region. A record that fits is not a stop, and the foot is inert.
  const overflow = (await field.getAttribute('data-overflow')) === 'true';
  expect(
    await page.evaluate(() => {
      const focusable = [
        ...document.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => {
        const style = getComputedStyle(element);
        return (
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          element.closest('[inert]') === null &&
          element.getClientRects().length > 0
        );
      });
      return focusable.map((element) => element.className);
    }),
  ).toEqual(overflow ? ['page__field'] : []);

  await page.evaluate(() => (document.body as HTMLElement).focus());
  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => document.activeElement?.className),
    overflow ? 'the scroll region is the first stop' : 'a fitting field is skipped',
  ).toBe(overflow ? 'page__field' : '');

  // Sample the whole reveal: at no frame between `preparing` and `settled` may
  // a foot control accept focus while it is painted nowhere. With the gate
  // fix, a focusable control is fully visible (visibility: visible and an
  // effective opacity above 0.9); before it, focus cannot land on it at all.
  const focusableButInvisible = await page.evaluate(async () => {
    const bad: { selector: string; state: string | null; opacity: number; visibility: string }[] =
      [];
    const deadline = performance.now() + 15_000;
    while (performance.now() < deadline) {
      const root = document.querySelector('.reading');
      const state = root?.getAttribute('data-reveal') ?? null;
      const stops = [...document.querySelectorAll<HTMLElement>('.page__control')];
      for (const element of stops) {
        const selector = element.className;
        if (element.getClientRects().length === 0) continue;
        const style = getComputedStyle(element);
        element.focus();
        if (document.activeElement !== element) continue;
        let node: HTMLElement | null = element;
        let opacity = 1;
        while (node && !node.classList.contains('reading')) {
          opacity = Math.min(opacity, Number.parseFloat(getComputedStyle(node).opacity));
          node = node.parentElement;
        }
        if (style.visibility !== 'visible' || opacity <= 0.9) {
          bad.push({ selector, state, opacity, visibility: style.visibility });
        }
      }
      if (state === 'settled') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    (document.activeElement as HTMLElement | null)?.blur();
    return bad;
  });
  expect(focusableButInvisible, 'no foot control takes focus while unseen').toEqual([]);

  // When the foot's own fade completes, it rejoins the tab order: field,
  // «تعبیر فال».
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
  expect(
    await page.locator('.page__foot').getAttribute('inert'),
    'the settled foot is not inert',
  ).toBeNull();

  const visibleChain = () =>
    page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      let node: HTMLElement | null = active;
      let visible = true;
      while (node && !node.classList.contains('reading')) {
        if (Number.parseFloat(getComputedStyle(node).opacity) <= 0.9) visible = false;
        node = node.parentElement;
      }
      return { className: active.className, visible };
    });

  // Start from the field itself, then walk to the ghazal page's controls:
  // «تعبیر غزل», the icon-only play button, and «ساخت تصویر».
  await field.focus();
  const stops = [await visibleChain()];
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Tab');
    stops.push(await visibleChain());
  }
  expect(stops.map((stop) => stop.className)).toEqual([
    'page__field',
    'page__control',
    'page__control page__control--audio',
    'page__control page__control--primary page__control--export',
  ]);
  expect(stops.every((stop) => stop.visible), 'every Tab stop is painted').toBe(true);
});

test('R21: the foot fades in over 300 ms and is never a stop while unseen', async ({ page }) => {
  // DESIGN § Reveal step 6 is a fade, not a pop: the foot's opacity must ramp
  // 0→1 so a reader sees the attribution and «تعبیر فال» arrive. The tab
  // order is kept clean by `inert` until the surface is `settled`, which is what
  // lets the fade be painted instead of held at 0 until the last frame.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();

  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();

  // One loop samples the foot's computed opacity on every frame until the
  // surface settles, and — while the foot is unpainted — keeps trying to focus
  // its controls: none may take focus, and the foot may only be gated by
  // `inert`, never by `visibility` (which is what made the pop).
  const sampled = await page.evaluate(async () => {
    const foot = document.querySelector('.page__foot') as HTMLElement;
    const surface = document.querySelector('.reading') as HTMLElement;
    const controls = [...document.querySelectorAll<HTMLElement>('.page__control')];
    const samples: { at: number; opacity: number }[] = [];
    const invisibleStops: string[] = [];
    const started = performance.now();
    let last = -1;
    let frame = 0;
    let state = surface.getAttribute('data-reveal');
    while (performance.now() - started < 20_000) {
      state = surface.getAttribute('data-reveal');
      const opacity = Number.parseFloat(getComputedStyle(foot).opacity);
      if (opacity !== last) {
        samples.push({ at: performance.now() - started, opacity });
        last = opacity;
      }
      if (state !== 'settled') {
        if (!foot.hasAttribute('inert')) invisibleStops.push(`not inert at ${opacity}`);
        if (opacity < 1 && frame % 8 === 0) {
          for (const control of controls) {
            control.focus();
            if (document.activeElement === control) {
              invisibleStops.push(`${control.className} took focus at ${opacity}`);
            }
          }
        }
      }
      if (state === 'settled') break;
      frame += 1;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    (document.activeElement as HTMLElement | null)?.blur();
    return { samples, invisibleStops, state };
  });

  expect(sampled.state, 'the reveal finished').toBe('settled');
  expect(sampled.invisibleStops, 'no foot control is a stop while unseen').toEqual([]);
  expect(sampled.samples.length, 'the foot was sampled across the reveal').toBeGreaterThan(1);
  expect(sampled.samples[0].opacity, 'the foot starts unpainted').toBe(0);
  expect(sampled.samples[sampled.samples.length - 1].opacity, 'and rests at full').toBe(1);

  // The measured evidence: the fade is a ramp. A single jump would have no
  // sample strictly between the ends; the compositor's 300 ms ease has plenty.
  const between = sampled.samples.filter((sample) => sample.opacity > 0.02 && sample.opacity < 0.98);
  console.log(
    `foot fade measured: ${between.length} intermediate frames, ` +
      `opacity ${between[0]?.opacity.toFixed(3) ?? '—'}…${between[between.length - 1]?.opacity.toFixed(3) ?? '—'}`,
  );
  expect(
    between.length,
    'the foot passes through intermediate opacity (a fade, not a single jump)',
  ).toBeGreaterThanOrEqual(2);
});

test('R8: every corpus ghazal fits the field on one page, 320–768', async ({ page }) => {
  test.setTimeout(300_000);
  const file = JSON.parse(
    readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
  ) as { schema: unknown; corpus: unknown; records: FixtureRecord[] };

  // The whole corpus, not a sample: the owner's bar is that no reader ever gets
  // a clipped ghazal, and a fit that holds for the median but not for the
  // eleven-bayt records is not that bar. The seam is replaced between redraws,
  // so one page load walks all thirty records at each width.
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ]) {
    await test.step(`${viewport.width}×${viewport.height}`, async () => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await page.getByRole('button', { name: OPEN }).click();
      await page.getByRole('button', { name: SKIP }).click();
      await expect(page.locator('.page__still')).toBeVisible();
      await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
        timeout: 10_000,
      });

      // «فال دوباره» is a step of the فال page and keeps the reader there, so
      // the loop turns back to the poem before measuring it.
      await page.getByRole('button', { name: 'تعبیر غزل' }).click();
      for (const record of file.records) {
        const payload = { schema: file.schema, corpus: file.corpus, ...record };
        await page.evaluate((injected) => {
          (window as unknown as { __faalDraw: () => unknown }).__faalDraw = () => ({ ok: injected });
        }, payload);
        await page.getByRole('button', { name: 'فال دوباره' }).click();
        await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
        await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
        await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
        await expect(page.locator('.couplet')).toHaveCount(record.ghazal.couplets.length);
        await page.evaluate(() => document.fonts.ready);

        const fit = await page.evaluate(() => {
          const field = document.querySelector('.page__field') as HTMLElement;
          return {
            over: field.scrollHeight - field.clientHeight,
            hint: document.querySelector('.page__hint') !== null,
            lastBottom: (
              document.querySelector('.couplet:last-of-type') as HTMLElement
            ).getBoundingClientRect().bottom,
            fieldBottom: field.getBoundingClientRect().bottom,
          };
        });
        expect(fit.over, `ghazal ${record.ghazal.number} fits on one page`).toBeLessThanOrEqual(4);
        expect(fit.hint, `ghazal ${record.ghazal.number} needs no scroll hint`).toBe(false);
        expect(
          fit.lastBottom,
          `ghazal ${record.ghazal.number} ends inside the field`,
        ).toBeLessThanOrEqual(fit.fieldBottom + 1);
        await page.getByRole('button', { name: 'تعبیر غزل' }).click();
      }
    });
  }
});

test('the فال has its own page: ghazal hidden, prose whole, share at hand', async ({ page }) => {
  await enterReading(page, { width: 390, height: 844 });
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
  const couplets = await page.locator('.couplet').count();
  expect(couplets).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'تعبیر غزل' }).click();

  // The sheet is turned: the poem is gone, the interpretation is the field, and
  // the head says which side of the page this is.
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(page.locator('.couplet')).toHaveCount(0);
  await expect(page.locator('.page__faal-text')).toBeVisible();
  await expect(page.getByRole('region', { name: 'تعبیر غزل' })).toBeVisible();
  await expect(page.locator('.page__title')).toHaveText('تعبیر غزل');
  // One announcement channel per turn (critique F16): the heading takes focus
  // and is read, so the live region is cleared rather than repeating it.
  await expect(page.locator('.page__live')).toHaveText('');
  await expect(page.locator('.page__head')).toBeFocused();

  // The whole interpretation fits the field, centred, with no scroll hint.
  const prose = await page.evaluate(() => {
    const field = document.querySelector('.page__field') as HTMLElement;
    const text = document.querySelector('.page__faal-text') as HTMLElement;
    const style = getComputedStyle(text);
    const fieldBox = field.getBoundingClientRect();
    const textBox = text.getBoundingClientRect();
    return {
      over: field.scrollHeight - field.clientHeight,
      size: Number.parseFloat(style.fontSize),
      line: Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize),
      inside: textBox.top >= fieldBox.top - 1 && textBox.bottom <= fieldBox.bottom + 1,
    };
  });
  expect(prose.over).toBeLessThanOrEqual(4);
  expect(prose.inside, 'the فال is wholly on the field').toBe(true);
  expect(prose.size).toBeGreaterThanOrEqual(14);
  expect(prose.line, 'the oracle keeps a 1.75 leading').toBeGreaterThanOrEqual(1.7);

  // The share control is the point of this page: it is on the fixed colophon,
  // not below a fold, and the way back to the poem is beside it.
  await expect(page.getByRole('button', { name: SHARE })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'فال دوباره' })).toBeVisible();
  await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  await expect(page.locator('.couplet')).toHaveCount(couplets);
  // A turn is heard through the heading it focuses, not through the live region
  // (critique F16).
  await expect(page.locator('.page__live')).toHaveText('');
  await expect(page.locator('.page__head')).toBeFocused();

  // A redraw from the فال page keeps the reader on the interpretation they asked
  // for (critique F4); it is a new draw, not a turn back to the poem.
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await page.getByRole('button', { name: 'فال دوباره' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(page.locator('.page__faal-text')).toBeVisible();

  // The turn is a page turn the browser can undo (critique F3): Back turns the
  // sheet instead of leaving the site, and the URL never grows a draw.
  const url = page.url();
  await page.goBack();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  expect(page.url()).toBe(url);
});

test('«بستن کتاب» ends the ritual and returns to the shut book', async ({ page }) => {
  await enterReading(page, { width: 390, height: 844 });
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');

  await page.getByRole('button', { name: 'بستن کتاب' }).click();
  const open = page.getByRole('button', { name: OPEN });
  await expect(open).toBeVisible();
  await expect(open).toBeFocused();
  await expect(page.locator('.reading')).toHaveCount(0);
  // Nothing was kept: the closed book is the whole surface again.
  expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('تعبیر غزل');
});

test('R9: the set page is unclipped and unchanged, 320 and 390', async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
  ]) {
    await test.step(`${viewport.width}×${viewport.height}`, async () => {
      await enterReading(page, viewport);
      await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
        timeout: 8_000,
      });
      // Fonts and the still are settled before the shot, and the field is at
      // its top with nothing focused: the comparison is of the set page, not of
      // a transition or a ring.
      await page.evaluate(async () => {
        await document.fonts.ready;
        await (document.querySelector('.page__still') as HTMLImageElement).decode();
        (document.activeElement as HTMLElement | null)?.blur();
        (document.querySelector('.page__field') as HTMLElement).scrollTop = 0;
      });
      // The export thumbnail is fetched from the template manifests, so the
      // shot waits for its bytes rather than racing the fetch.
      await page
        .locator('.page__export-thumb')
        .evaluate((image) => (image as HTMLImageElement).decode().catch(() => undefined));

      // R9 — 0.2 % pixel tolerance: a joined glyph changes many pixels in its
      // cell, while a sub-pixel layout wobble does not.
      await expect(page.locator('.reading')).toHaveScreenshot(
        `reading-${viewport.width}.png`,
        { maxDiffPixelRatio: 0.002, animations: 'disabled' },
      );
    });
  }
});

test('a window under 252 px asks for portrait and still renders the poem', async ({ page }) => {
  await enterReading(page, { width: 240, height: 480 });
  // 92 % of 240 px is 221 px of column — under the 240 px threshold.
  await expect(page.getByText(PORTRAIT)).toBeVisible();
  await expect(page.locator('.couplet')).toHaveCount(LONGEST.ghazal.couplets.length);

  // Portrait keeps the calm line out of the way.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText(PORTRAIT)).toBeHidden();
});
