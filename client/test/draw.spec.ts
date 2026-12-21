// U5 e2e — the draw state machine: R5, R6 (renderer gate), R7, R12, R19, R22.
//
// `kernel.spec.ts` asks what one visitor gets; this file asks whether asking a
// second time is safe: the record is replaced in place (new number, old text
// gone, one whole ghazal), the field resets, the reveal never replays, no clip
// is fetched, the URL and the browser stay empty, and every failure keeps the
// content, tells the reader one sentence and offers «تلاش دوباره».
//
// Two observability contracts make the timing assertable instead of guessed:
//
// 1. **The test seam** — `window.__faalDraw`, documented in
//    `src/corpus/fixtures.ts`. Installed here before the app boots, it answers
//    `{ ok: payload }`, `{ fail: code, retryAfterMs }` or `undefined` (fall
//    through to the real snapshot). It records every call with a
//    `performance.now()` stamp and whether its `signal` was aborted by the time
//    the call settled, so an injected failure, a retry's sleep and the abort of
//    a superseded draw are all read from the page rather than inferred.
// 2. **The surface's own counters** — `.app[data-retry]` is the number of
//    automatic retries the current request made, and `[data-retry-wait]` is the
//    milliseconds it honoured (`Retry-After`, or the 1.5 s default).
//
// Everything runs at 390×844, the kernel journey's phone.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

interface FixtureRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
  };
  faal: { text: string; source: 'recovered' | 'authored'; reviewed: string };
}

interface SeamCall {
  at: number;
  exclude: number | null;
  abortedAtResolution: boolean;
}

type SeamMode = 'pass' | 'contract' | 'delay';

interface SeamState {
  mode: SeamMode;
  failLeft: number;
  failCode: string;
  retryAfterMs: number;
  delayMs: number;
  payload: unknown;
  calls: SeamCall[];
}

declare global {
  interface Window {
    __faal: SeamState;
    __faalDraw: (options: { exclude?: number; signal?: AbortSignal }) => unknown;
    __reveal: { values: string[] };
  }
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { records: FixtureRecord[] };

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const REDRAW = 'فال دوباره';
const RETRY = 'تلاش دوباره';

const NO_GHAZAL = 'فال تازه‌ای نیامد. دوباره بکوشید.';
const UNAVAILABLE = 'فال نیامد. دوباره بکوشید.';
const CONTRACT = 'فال این بار درست نیامد. دوباره بکوشید.';

interface Wire {
  clips: string[];
  console: string[];
  violations: string[];
}

/** The network, the console and the reveal attribute, watched from before boot. */
async function watch(page: Page): Promise<Wire> {
  const wire: Wire = { clips: [], console: [], violations: [] };

  await page.addInitScript(() => {
    const store = window as unknown as {
      __violations: string[];
      __reveal: { values: string[] };
    };
    store.__violations = [];
    store.__reveal = { values: [] };
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });

    // R19 — every distinct value `data-reveal` ever carries, in order. A redraw
    // that re-entered `preparing` would appear as a second entry.
    const inspect = () => {
      const surface = document.querySelector('.reading[data-reveal]');
      const value = surface?.getAttribute('data-reveal');
      if (!value) return;
      const values = store.__reveal.values;
      if (values[values.length - 1] !== value) values.push(value);
    };
    new MutationObserver(inspect).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-reveal'],
    });
  });

  page.on('console', (message) => {
    if (message.type() === 'error') wire.console.push(message.text());
  });
  page.on('pageerror', (error) => wire.console.push(String(error)));
  page.on('request', (request) => {
    if (request.url().endsWith('.mp4')) wire.clips.push(request.url());
  });

  return wire;
}

/** Install the documented seam (see the file header) before the app boots. */
async function installSeam(page: Page) {
  await page.addInitScript(() => {
    const state: SeamState = {
      mode: 'pass',
      failLeft: 0,
      failCode: 'unavailable',
      retryAfterMs: 1_500,
      delayMs: 0,
      payload: null,
      calls: [],
    };
    window.__faal = state;

    window.__faalDraw = (options: { exclude?: number; signal?: AbortSignal }) => {
      const call: SeamCall = {
        at: performance.now(),
        exclude: options?.exclude ?? null,
        abortedAtResolution: false,
      };
      state.calls.push(call);

      if (state.mode === 'pass') {
        if (state.failLeft > 0) {
          state.failLeft -= 1;
          return { fail: state.failCode, retryAfterMs: state.retryAfterMs };
        }
        return undefined;
      }

      if (state.mode === 'contract') return { ok: state.payload };

      // `delay`: settle with the real snapshot after a while, unless the island
      // has already superseded this draw — then settle immediately and record
      // that the signal had been aborted.
      const signal = options?.signal;
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          call.abortedAtResolution = Boolean(signal?.aborted);
          resolve(undefined);
        };
        if (signal?.aborted) {
          finish();
          return;
        }
        const timer = setTimeout(finish, state.delayMs);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            finish();
          },
          { once: true },
        );
      });
    };
  });
}

const seam = (page: Page) => page.evaluate(() => window.__faal);

async function setSeam(page: Page, patch: Partial<SeamState>) {
  await page.evaluate((next) => Object.assign(window.__faal, next), patch);
}

const numberText = (page: Page) => page.locator('.page__number').textContent();

async function enterReading(page: Page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
}

/** Turn to the فال page, where «فال دوباره» lives: the ghazal page's foot
    carries only «تعبیر فال» (DESIGN § Foot). */
async function toFaal(page: Page) {
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
}

/** The one fixture record whose every couplet is on the page (as kernel does). */
async function recordOnPage(page: Page) {
  const text = (await page.locator('[data-phase="reading"]').textContent()) ?? '';
  const matched = snapshot.records.filter((record) =>
    record.ghazal.couplets.every(
      (couplet) => text.includes(couplet.first) && text.includes(couplet.second),
    ),
  );
  expect(matched, 'exactly one fixture record is on the page').toHaveLength(1);
  return matched[0];
}

async function expectQuiet(page: Page, wire: Wire) {
  wire.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  expect(wire.violations, 'CSP violations').toEqual([]);
  expect(wire.console, 'console errors').toEqual([]);
}

test('R5/R7/R19/R22: ten redraws replace the record in place, once', async ({ page }) => {
  const wire = await watch(page);
  await installSeam(page);
  await enterReading(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });

  const href = page.url();
  const clipsAfterEntry = wire.clips.length;
  const field = page.getByRole('region', { name: 'غزل' });
  const first = await recordOnPage(page);
  const firstNumber = await numberText(page);

  // Every corpus ghazal now fits the field on one page (R8, page.spec), so the
  // field starts at its own top: the reset the redraws below assert is a
  // property of the draw path, not a scroll the reader had to make first.
  expect(
    await page.locator('.page__live').textContent(),
    'the live region is empty until a draw is an event',
  ).toBe('');

  await toFaal(page);
  await page.getByRole('button', { name: REDRAW }).click();
  await expect.poll(() => numberText(page)).not.toBe(firstNumber);

  // R15 / DESIGN.md § Accessibility decisions — a redraw is announced politely
  // and hands focus to the heading of the side the reader is on, without moving
  // the document under them. A redraw keeps that side (critique F4), so the new
  // interpretation replaces the old one in front of the reader.
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  const falAfter = (await page.locator('.page__faal-text').textContent())?.trim() ?? '';
  const announcement = (await page.locator('.page__live').textContent())?.trim() ?? '';
  expect(announcement, '«فال تازه» is what the reader hears').toContain('فال تازه');
  expect(announcement, 'and it names the فال it is about').toContain(
    (await numberText(page))?.trim() ?? '',
  );
  await expect(page.locator('.page__live')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('.page__head')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY), 'focus does not scroll the page').toBe(0);

  // «بازگشت به غزل» brings the poem back: the record is whole and the old one
  // is gone (R22).
  await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  const second = await recordOnPage(page);
  expect(second.faal.text, 'the فال the reader saw was the new record’s').toBe(falAfter);
  expect(second.ghazal.number).not.toBe(first.ghazal.number);
  await expect(page.locator('.couplet')).toHaveCount(second.ghazal.couplets.length);
  const body = (await page.locator('[data-phase="reading"]').textContent()) ?? '';
  for (const couplet of first.ghazal.couplets) {
    expect(body, 'the first record’s text is gone').not.toContain(couplet.first);
  }

  // In place: no reload, no URL, no clip, no reveal replay, field at its top.
  expect(page.url()).toBe(href);
  expect(wire.clips.length, 'a redraw requests no clip (R5)').toBe(clipsAfterEntry);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled');
  await expect(field).toHaveJSProperty('scrollTop', 0);

  // R5 — the redraw asked the adapter not to return the record it replaced.
  const calls = (await seam(page)).calls;
  expect(calls[0].exclude, 'the first draw excludes nothing').toBeNull();
  expect(calls[1].exclude, 'the redraw sends the current number').toBe(first.ghazal.number);

  // Ten in a row: each differs from its predecessor (the exclusion is the
  // currently displayed number) and each resets the field. The reader stays on
  // the فال page, so each round turns back for the next.
  let previous = await numberText(page);
  for (let round = 0; round < 10; round += 1) {
    await toFaal(page);
    await page.getByRole('button', { name: REDRAW }).click();
    await expect
      .poll(() => numberText(page), { message: `redraw ${round + 1} changes the record` })
      .not.toBe(previous);
    previous = await numberText(page);
    await expect(field, `redraw ${round + 1} resets the field`).toHaveJSProperty('scrollTop', 0);
    await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
    await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  }

  // R19 — the reveal advanced exactly once, at entry, and stays settled.
  const reveal = await page.evaluate(() => window.__reveal.values);
  expect(reveal.filter((value) => value === 'preparing'), 'one entry, one reveal').toHaveLength(1);
  expect(reveal.filter((value) => value === 'revealing')).toHaveLength(1);
  expect(reveal[reveal.length - 1]).toBe('settled');

  // R7 — nothing stored and nothing in the URL.
  expect(page.url()).toBe(href);
  expect(
    await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
    })),
  ).toEqual({ local: 0, session: 0, cookie: '' });

  await expectQuiet(page, wire);
});

test('R12: no_ghazal is manual only, keeps the content and clears on retry', async ({ page }) => {
  const wire = await watch(page);
  await installSeam(page);
  await enterReading(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });

  const before = await numberText(page);
  const couplets = await page.locator('.couplet').count();
  const baseline = (await seam(page)).calls.length;

  await setSeam(page, { failLeft: 1, failCode: 'no_ghazal', retryAfterMs: 300 });
  await toFaal(page);
  await page.getByRole('button', { name: REDRAW }).click();

  await expect(page.getByRole('alert')).toHaveText(NO_GHAZAL);
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();

  // The content is kept and the draw was not retried automatically. The page
  // that failed was the فال side, so the poem is checked by turning back.
  expect(await numberText(page)).toBe(before);
  await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
  await expect(page.locator('.couplet')).toHaveCount(couplets);
  expect((await seam(page)).calls.length - baseline, 'no automatic retry').toBe(1);

  // «تلاش دوباره» is the way back, and a success clears the sentence.
  await setSeam(page, { failLeft: 0 });
  await page.getByRole('button', { name: RETRY }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect.poll(() => numberText(page)).not.toBe(before);
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();

  await expectQuiet(page, wire);
});

test('R12: unavailable retries exactly once, then offers the control', async ({ page }) => {
  const wire = await watch(page);
  await installSeam(page);
  await enterReading(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });

  const before = await numberText(page);
  const baseline = (await seam(page)).calls.length;

  await setSeam(page, { failLeft: 2, failCode: 'unavailable', retryAfterMs: 300 });
  await toFaal(page);
  await page.getByRole('button', { name: REDRAW }).click();

  // Two calls: the draw and its one automatic retry, separated by the wait the
  // error asked for.
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE);

  const calls = (await seam(page)).calls.slice(baseline);
  expect(calls, 'one draw, one retry — no more').toHaveLength(2);
  expect(calls[1].at - calls[0].at, 'the retry honoured Retry-After').toBeGreaterThanOrEqual(280);

  // The surface published the sleep, and the content is still the old record.
  await expect(page.locator('.app')).toHaveAttribute('data-retry', '1');
  await expect(page.locator('.app')).toHaveAttribute('data-retry-wait', '300');
  expect(await numberText(page)).toBe(before);
  expect((await seam(page)).calls.length - baseline, 'no third attempt').toBe(2);

  await expectQuiet(page, wire);
});

test('R6/R12: a record without reviewed is an error, not a page', async ({ page }) => {
  const wire = await watch(page);
  await installSeam(page);

  await page.goto('/');
  await page.waitForLoadState('networkidle');

  const record = snapshot.records[0];  const { reviewed: _reviewed, ...unreviewed } = record.faal;
  await setSeam(page, {
    mode: 'contract',
    payload: {
      schema: 1,
      corpus: '2026-12-19',
      ghazal: record.ghazal,
      faal: unreviewed,
    },
  });

  await page.getByRole('button', { name: OPEN }).click();

  // The book stays shut: one sentence, one recovery control, no page, no half
  // record, and no unhandled rejection (checked by expectQuiet below).
  await expect(page.getByRole('alert')).toHaveText(CONTRACT);
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
  await expect(page.locator('.page')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'غزل' })).toHaveCount(0);
  // The book is shut again: no cinematic element survives the failure.
  await expect(page.locator('.cinematic')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);

  // The recovery control is real: the next draw opens the book.
  await setSeam(page, { mode: 'pass', payload: null });
  await page.getByRole('button', { name: RETRY }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await expectQuiet(page, wire);
});

test('a second press aborts the draw in flight and the newer one lands', async ({ page }) => {
  const wire = await watch(page);
  await installSeam(page);
  await enterReading(page);
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 8_000,
  });

  const before = await numberText(page);
  const baseline = (await seam(page)).calls.length;

  await setSeam(page, { mode: 'delay', delayMs: 2_500 });
  await toFaal(page);
  await page.getByRole('button', { name: REDRAW }).click();

  // Screen C `drawing`: content kept, both controls say they are not taking a
  // press, and the label is still on the page.
  await expect(page.locator('.app')).toHaveAttribute('data-drawing', 'true');
  await expect(page.getByRole('button', { name: REDRAW })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(await numberText(page)).toBe(before);

  // A second press supersedes the first rather than queueing behind it.
  //
  // Playwright's own `click()` waits for an `aria-disabled` control to become
  // enabled; a real browser does not (only the `disabled` attribute blocks a
  // press, and the app deliberately uses neither). `force` therefore skips the
  // harness's actionability gate and delivers the press the state machine is
  // supposed to absorb.
  await page.getByRole('button', { name: REDRAW }).click({ force: true });
  await expect(page.locator('.app')).toHaveAttribute('data-drawing', 'false', { timeout: 5_000 });
  await expect.poll(() => numberText(page)).not.toBe(before);
  await expect(page.getByRole('alert')).toHaveCount(0);

  const calls = (await seam(page)).calls.slice(baseline);
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect(calls[0].abortedAtResolution, 'the first draw was aborted').toBe(true);
  expect(calls[calls.length - 1].abortedAtResolution, 'the last draw landed').toBe(false);

  await expectQuiet(page, wire);
});

test('R12: a skip during a pending draw never leaves a blank surface', async ({ page }) => {
  // The reviewer's first repro: a draw that never settles. «رد کردن» must not
  // enter `reading` before a record exists, so the cinematic/loading layer stays
  // up and `.app` is never an empty box.
  await page.addInitScript(() => {
    window.__faalDraw = () => new Promise<never>(() => {});
  });

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForTimeout(120);
  await page.getByRole('button', { name: SKIP }).click();

  // No record, no page: the surface that is up is still the ritual's.
  await expect(page.locator('.reading')).toHaveCount(0);
  await expect(page.locator('.cinematic')).toBeVisible();
  await expect(page.getByRole('button', { name: SKIP })).toBeVisible();
  expect(
    await page.evaluate(() => (document.querySelector('.app') as HTMLElement).children.length),
    '.app is not blank',
  ).toBeGreaterThan(0);
  expect(
    await page.evaluate(() => {
      const visible = [...(document.querySelector('.app') as HTMLElement).children].filter(
        (child) => (child as HTMLElement).getClientRects().length > 0,
      );
      return visible.length;
    }),
    'a visible surface remains',
  ).toBeGreaterThan(0);

  // Still no page 800 ms later while the draw is pending.
  await page.waitForTimeout(800);
  await expect(page.locator('.reading')).toHaveCount(0);
  await expect(page.locator('.cinematic')).toBeVisible();
});

test('R12: a skip during a failed draw leaves both recovery controls live', async ({ page }) => {
  // The reviewer's second repro: skip, the unavailable failure settles, and
  // «تلاش دوباره» must start a new draw rather than being dead state.
  await page.addInitScript(() => {
    const calls: number[] = [];
    (window as unknown as { __skipDrawCalls: number[] }).__skipDrawCalls = calls;
    window.__faalDraw = () => {
      calls.push(performance.now());
      return { fail: 'unavailable' };
    };
  });

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForTimeout(120);
  await page.getByRole('button', { name: SKIP }).click();

  // The one automatic retry settles into the doorway's calm error.
  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE, { timeout: 8_000 });
  const retry = page.getByRole('button', { name: RETRY });
  await expect(retry).toBeVisible();
  await expect(page.locator('.cinematic')).toHaveCount(0);
  await expect(page.getByRole('button', { name: OPEN })).toBeEnabled();

  const before = await page.evaluate(
    () => (window as unknown as { __skipDrawCalls: number[] }).__skipDrawCalls.length,
  );
  expect(before, 'the draw and its one automatic retry').toBe(2);

  await retry.click();

  // A new draw call happened and the state moved: the book is loading again,
  // then the same honest error — never a stranded idle surface.
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __skipDrawCalls: number[] }).__skipDrawCalls.length,
      ),
    )
    .toBeGreaterThan(before);
  await expect(page.locator('.app')).toHaveAttribute('data-phase', 'loading');
  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE, { timeout: 8_000 });
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
});

test('R12: a draw that never settles hits the deadline and offers the retry', async ({ page }) => {
  // The reviewer's repro: an adapter that never settles left the reader on a
  // ritual with an inert «رد کردن» and no path but a reload. The controller now
  // holds the plan's 8 s deadline for every adapter; the documented override
  // `window.__faalDeadlineMs` shortens the same clock so the test does not sleep.
  await page.addInitScript(() => {
    const calls: number[] = [];
    (window as unknown as { __deadlineCalls: number[] }).__deadlineCalls = calls;
    (window as unknown as { __faalDeadlineMs: number }).__faalDeadlineMs = 250;
    window.__faalDraw = () => {
      calls.push(performance.now());
      return new Promise<never>(() => {});
    };
  });

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForTimeout(120);
  await page.getByRole('button', { name: SKIP }).click();

  // The deadline maps to the calm `unavailable` surface: one sentence, one
  // recovery control, and the book shut again — no blank page, no stuck ritual.
  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE, { timeout: 5_000 });
  const retry = page.getByRole('button', { name: RETRY });
  await expect(retry).toBeVisible();
  await expect(page.locator('.cinematic')).toHaveCount(0);
  await expect(page.getByRole('button', { name: OPEN })).toBeEnabled();

  const callCount = () =>
    page.evaluate(() => (window as unknown as { __deadlineCalls: number[] }).__deadlineCalls.length);
  const before = await callCount();
  expect(before, 'exactly one draw ran before the deadline').toBe(1);

  // «تلاش دوباره» is live: it starts a new draw, which hits the same deadline
  // and returns the same surface — never a dead control.
  await retry.click();
  await expect.poll(callCount, { message: 'the retry starts a new draw' }).toBeGreaterThan(before);
  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE, { timeout: 5_000 });
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
});
