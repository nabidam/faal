// The reveal e2e — U3's module obligation: R4, R18, R19 and R21.
//
// What this spec owns, and why it is a file of its own rather than more of
// `kernel.spec.ts`: the kernel asks *what the visitor gets*; the page spec asks
// whether the supplied sheet is still whole. This one asks about time — the
// identifier is on screen immediately, the poetry waits for the still and the
// fonts, the stagger lands inside its budget, the page does not reflow while it
// happens, it happens exactly once, and reduced motion never starts it at all.
//
// Timing is read from inside the page, never guessed from a sleep. An init
// script observes the reading surface from the document, records when it
// appears (`entryAt`), when the number reaches full opacity (`identifierAt`),
// and every distinct `data-reveal` value it ever carries (`sequence`, from
// which entries into `revealing` are counted). The couplets' schedule is read
// back from their computed `animation-delay` at the moment `revealing` is
// applied, so the last-verse budget is asserted against the browser's own
// numbers rather than a copy of the stylesheet. Layout shifts are collected by
// a `PerformanceObserver` and summed for the reveal window only.
//
// Everything runs at 390×844, the kernel journey's phone, entering through
// «رد کردن» — the shortest path to the page, and the one that leaves the gate
// the least time to hide behind a cinematic.

import { expect, test, type Page } from 'playwright/test';

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';

interface AnimationTiming {
  delay: number;
  duration: number;
  name: string;
  keys: Record<string, unknown>[];
}

interface LayoutShift {
  at: number;
  value: number;
  recentInput: boolean;
}

interface RevealLog {
  entryAt: number | null;
  identifierAt: number | null;
  revealAt: number | null;
  settledAt: number | null;
  sequence: string[];
  revealing: number;
  firstPaint: {
    reveal: string | null;
    number: number | null;
    couplets: (number | null)[];
    animations: number;
  } | null;
  verseCount: number;
  verses: (AnimationTiming | null)[];
  fal: AnimationTiming | null;
  foot: AnimationTiming | null;
  layouts: LayoutShift[];
}

declare global {
  interface Window {
    __reveal: RevealLog;
  }
}

/**
 * Record the reading surface's reveal lifecycle from before the app boots.
 * Plain script, serialised into the page: it runs before hydration, which is
 * the only way to see the surface's very first paint.
 */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const log: RevealLog = {
      entryAt: null,
      identifierAt: null,
      revealAt: null,
      settledAt: null,
      sequence: [],
      revealing: 0,
      firstPaint: null,
      verseCount: 0,
      verses: [],
      fal: null,
      foot: null,
      layouts: [],
    };
    window.__reveal = log;

    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          log.layouts.push({ at: shift.startTime, value: shift.value, recentInput: shift.hadRecentInput });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // `layout-shift` is Chromium-only; the assertion below then sees zero
      // entries, which is why the browser is pinned to the Chrome channel.
    }

    const opacity = (selector: string) => {
      const element = document.querySelector(selector);
      return element ? Number.parseFloat(getComputedStyle(element).opacity) : null;
    };

    const timing = (element: Element | null): AnimationTiming | null => {
      if (!element) return null;
      const style = getComputedStyle(element);
      const animation = element.getAnimations()[0];
      return {
        delay: Number.parseFloat(style.animationDelay) * 1000,
        duration: Number.parseFloat(style.animationDuration) * 1000,
        name: style.animationName,
        keys: animation
          ? (animation.effect?.getKeyframes() as unknown as Record<string, unknown>[])
          : [],
      };
    };

    const inspect = () => {
      const surface = document.querySelector('.reading[data-reveal]');
      if (!surface) return;

      if (log.entryAt === null) {
        log.entryAt = performance.now();
        log.firstPaint = {
          reveal: surface.getAttribute('data-reveal'),
          number: opacity('.page__number'),
          couplets: [...document.querySelectorAll('.couplet__line')].map((line) =>
            Number.parseFloat(getComputedStyle(line).opacity),
          ),
          animations: surface.getAnimations({ subtree: true }).length,
        };

        const watchIdentifier = () => {
          if ((opacity('.page__number') ?? 0) > 0.98) {
            log.identifierAt = performance.now();
            return;
          }
          requestAnimationFrame(watchIdentifier);
        };
        requestAnimationFrame(watchIdentifier);
      }

      const value = surface.getAttribute('data-reveal');
      if (!value || log.sequence[log.sequence.length - 1] === value) return;
      log.sequence.push(value);

      if (value === 'revealing') {
        log.revealing += 1;
        if (log.revealAt === null) {
          log.revealAt = performance.now();
          // One frame later the stylesheet has applied: read the schedule the
          // browser is actually running, then never again.
          requestAnimationFrame(() => {
            const couplets = [...document.querySelectorAll('.page__couplets .couplet')];
            log.verseCount = couplets.length;
            log.verses = couplets.map((couplet) =>
              timing(couplet.querySelector('.couplet__line')),
            );
            log.fal = timing(document.querySelector('.page__faal'));
            log.foot = timing(document.querySelector('.page__foot'));
          });
        }
      }

      if (value === 'settled') log.settledAt = performance.now();
    };

    new MutationObserver(inspect).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-reveal'],
    });
  });
}

const read = (page: Page) => page.evaluate(() => window.__reveal);

/** Every couplet at full opacity — the last step of the stagger has landed. */
const waitForPoem = (page: Page) =>
  page.waitForFunction(
    () => {
      const lines = [...document.querySelectorAll('.couplet__line')];
      return (
        lines.length > 0 &&
        lines.every((line) => Number.parseFloat(getComputedStyle(line).opacity) > 0.99)
      );
    },
    undefined,
    { timeout: 8_000 },
  );

async function enterReading(page: Page) {
  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await page.waitForFunction(() => window.__reveal.entryAt !== null);
}

test('R21/R19: the number first, the verses inside 1.7 s, once — and no reflow', async ({ page }) => {
  await watch(page);
  await enterReading(page);

  // R21 — the identifier is not gated: it is fully visible within 350 ms of
  // entry even though the couplets are still invisible.
  await page.waitForFunction(() => window.__reveal.identifierAt !== null, undefined, {
    timeout: 5_000,
  });
  const first = await read(page);
  expect(first.entryAt).not.toBeNull();
  expect(first.identifierAt! - first.entryAt!).toBeLessThanOrEqual(350);

  // The page's own first paint is `preparing`: the couplets exist, occupy their
  // final boxes, and are painted nowhere.
  expect(first.firstPaint!.reveal).toBe('preparing');
  expect(first.firstPaint!.couplets.length).toBeGreaterThan(0);
  expect(first.firstPaint!.couplets.every((value) => value === 0), 'poetry invisible at entry').toBe(
    true,
  );

  // The poem arrives…
  await waitForPoem(page);
  const revealed = await read(page);
  expect(revealed.verseCount).toBe(await page.locator('.couplet').count());
  expect(revealed.verses.filter(Boolean).length).toBe(revealed.verseCount);

  // …on schedule: the cap puts the last couplet at 1.6 s, and R21 allows 1.7 s
  // from entry. The number below is the browser's own delay plus the recorded
  // start of `revealing` — no sleep, no copied stylesheet.
  const last = revealed.verses[revealed.verses.length - 1]!;
  expect(last.delay, 'the stagger cap').toBeLessThanOrEqual(1600);
  const lastStart = revealed.revealAt! + last.delay - revealed.entryAt!;
  expect(lastStart, 'last verse begins within the budget').toBeLessThanOrEqual(1700);
  expect(revealed.revealAt! - revealed.entryAt!, 'the gate is not the budget').toBeLessThan(300);
  console.log(
    `reveal measured: identifier ${(first.identifierAt! - first.entryAt!).toFixed(0)} ms, ` +
      `gate ${(revealed.revealAt! - revealed.entryAt!).toFixed(0)} ms, ` +
      `last verse ${lastStart.toFixed(0)} ms`,
  );

  // R21 — opacity plus ≤ 8 px of Y, nothing else, and never the page.
  const keyframeProps = revealed.verses
    .flatMap((verse) => verse?.keys ?? [])
    .flatMap((key) => Object.keys(key))
    .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key));
  expect(new Set(keyframeProps)).toEqual(new Set(['opacity', 'transform']));
  for (const verse of revealed.verses) {
    for (const key of verse?.keys ?? []) {
      const transform = String(key.transform ?? '');
      const rise = Number.parseFloat(/translateY\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? '0');
      expect(Number.isFinite(rise)).toBe(true);
      expect(Math.abs(rise), `Y of "${transform}"`).toBeLessThanOrEqual(8);
    }
  }
  expect(await page.evaluate(() => document.querySelector('.page')!.getAnimations().length)).toBe(0);
  expect(
    await page.evaluate(() => document.querySelector('.page__still')!.getAnimations().length),
  ).toBe(0);

  // R19 — one advance, and the surface rests in `settled`.
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });
  const settled = await read(page);
  expect(settled.sequence).toEqual(['preparing', 'revealing', 'settled']);
  expect(settled.revealing).toBe(1);

  // No reflow while it happened. Every layout-shift entry in the reveal window
  // is summed — including any that a recent input would normally let CLS
  // discount, because a shift the reader can see is still a shift — and the
  // number is reported, not just asserted.
  const shifts = settled.layouts.filter(
    (shift) => shift.at >= (settled.revealAt ?? 0) && shift.at <= (settled.settledAt ?? Infinity),
  );
  const cls = shifts.reduce((total, shift) => total + shift.value, 0);
  console.log(
    `CLS contribution measured: ${cls.toFixed(5)} over the reveal window ` +
      `(${shifts.length} shift ${shifts.length === 1 ? 'entry' : 'entries'})`,
  );
  expect(cls, 'CLS contribution measured').toBeLessThan(0.01);

  // R19 — a re-render that is not a draw: the resize re-measures the field and
  // the focus change re-renders the hint. Neither may start a second reveal.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('.page__field').focus();
  await page.locator('.page__field').blur();
  await page.waitForTimeout(400);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled');
  const after = await read(page);
  expect(after.revealing).toBe(1);
  expect(after.sequence).toEqual(['preparing', 'revealing', 'settled']);
  expect(
    await page.evaluate(
      () => document.querySelector('.reading')!.getAnimations({ subtree: true }).length,
    ),
    'nothing is left running',
  ).toBe(0);
});

test('R18: a still delayed 1 s holds the poem, never the identifier', async ({ page }) => {
  await watch(page);
  await page.route('**/page-still.jpg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

  await enterReading(page);

  // While the still is in flight the page is `preparing`: the couplets are
  // painted nowhere and the number is already on screen.
  await page.waitForTimeout(400);
  const pending = await page.evaluate(() => ({
    reveal: document.querySelector('.reading')!.getAttribute('data-reveal'),
    couplets: [...document.querySelectorAll('.couplet__line')].map((line) =>
      Number.parseFloat(getComputedStyle(line).opacity),
    ),
    number: Number.parseFloat(getComputedStyle(document.querySelector('.page__number')!).opacity),
  }));
  expect(pending.reveal).toBe('preparing');
  expect(pending.couplets.every((value) => value === 0), 'poetry invisible').toBe(true);
  expect(pending.number, 'the identifier is up').toBe(1);

  // Still pending at 800 ms — the gate is what is holding the poem back.
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.querySelector('.reading')!.getAttribute('data-reveal')))
    .toBe('preparing');
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('.couplet__line')].every(
        (line) => Number.parseFloat(getComputedStyle(line).opacity) === 0,
      ),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.querySelector('.page__number')!).opacity),
    ),
    'the identifier was visible the whole wait',
  ).toBe(1);

  // Once the route resolves, the gate opens on its own and the poem reveals,
  // once — the delay only ever cost the couplets and the فال.
  await page.waitForFunction(() => window.__reveal.revealing === 1, undefined, { timeout: 8_000 });
  await waitForPoem(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });

  const late = await read(page);
  expect(late.revealAt! - late.entryAt!, 'the gate waited for the still').toBeGreaterThanOrEqual(
    700,
  );
  expect(late.identifierAt! - late.entryAt!, 'the number never waited').toBeLessThanOrEqual(350);
  expect(late.revealing).toBe(1);
  expect(late.sequence).toEqual(['preparing', 'revealing', 'settled']);
});

test('R18: a still that fails still opens the gate on the paper ground', async ({ page }) => {
  await watch(page);
  await page.route('**/page-still.jpg', (route) => route.abort());

  await enterReading(page);

  await waitForPoem(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });
  const state = await read(page);
  expect(state.revealing).toBe(1);
  expect(state.sequence).toEqual(['preparing', 'revealing', 'settled']);
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('.page')!).backgroundColor),
    'the ground behind a missing still is --paper',
  ).toBe('rgb(228, 215, 189)');
});

test('R4: reduced motion paints the poetry final, with nothing running', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watch(page);

  const clips: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.mp4')) clips.push(request.url());
  });

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForFunction(() => window.__reveal.entryAt !== null);

  // First paint of the poetry *is* the final state: no preparing, no fade.
  const state = await read(page);
  expect(state.firstPaint!.reveal).toBe('settled');
  expect(state.firstPaint!.number, 'the number is final').toBe(1);
  expect(state.firstPaint!.couplets.length).toBeGreaterThan(0);
  expect(state.firstPaint!.couplets.every((value) => value === 1), 'poetry final at first paint')
    .toBe(true);
  expect(state.firstPaint!.animations, 'nothing was ever running').toBe(0);
  expect(state.sequence).toEqual(['settled']);
  expect(state.revealing).toBe(0);

  // Re-assert the kernel's guarantee at this surface, then wait long enough to
  // have seen a replay if there was one.
  expect(clips, 'reduced motion requests no .mp4').toEqual([]);
  expect(await page.locator('video').count()).toBe(0);
  expect(await page.getByRole('button', { name: SKIP }).count()).toBe(0);
  await page.waitForTimeout(2_000);
  expect(await read(page).then((later) => later.sequence)).toEqual(['settled']);
  expect(
    await page.evaluate(
      () => document.querySelector('.reading')!.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.couplet__line')!).animationName,
    ),
    'no keyframes are defined for the poetry',
  ).toBe('none');
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
});
