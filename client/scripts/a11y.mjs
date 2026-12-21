#!/usr/bin/env node
// The accessibility gate — U9's own contract (PLAN § 3 R15/R16, § 6 U9, § 7).
//
//   npm run a11y
//
// Serves the built app through `scripts/preview.py --compress` (so every run
// happens under the production CSP, exactly like `npm run size` and `npm run
// measure`), drives it with the installed stable Chrome, and runs axe from
// `@axe-core/playwright` against **every screen state** PLAN § 4 names — not
// just the two resting screens a single page load happens to pass through.
// Each state is entered the way a reader enters it (a tap, «رد کردن», a failed
// draw, a radio change, a save), through the product's own documented seams
// where a state needs a slow network or a refusal; no state is faked with DOM
// surgery, and no rule is disabled to make a state pass.
//
// Two viewports, as U9 asks: the kernel journey's phone (390×844) and the
// desktop column (1440×900). The one exception is **narrow window**, whose
// whole point is a field under 240 px — the zoomed sheet keeps a wide column on
// every phone, so this state exists only below a 252 px window
// (`.page__portrait` is `(max-width: 252px)`); it runs at 240×480, once, and
// says so in the report instead of pretending a 390×844 phone can show it.
//
// Report contract: one line per state and viewport, and for a failure the rule
// id plus how many nodes it hit. Any violation — or a state that could not be
// reached — exits 1: an unreachable state is a broken gate, not a pass.
//
// Rules excluded by name, if any, live in EXCLUDED below with the one line of
// why. An empty list is the point.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import { startPreview } from './first-paint.mjs';

/** WCAG 2.1 A/AA plus axe's best-practice set (U9's own wording). */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

/**
 * Rules that would be disabled, each with its reason. Nothing is listed: every
 * state below is expected to pass the full set. A violation is a product
 * defect, and the fix belongs in `src/`, not here.
 */
const EXCLUDED = [];

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
/** The narrow state's own viewport: 92 % of 240 px is a 221 px column. */
const NARROW = { width: 240, height: 480 };

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const REDRAW = 'فال دوباره';
const SHARE = 'ساخت تصویر فال';
const SAVE = 'ذخیرهٔ تصویر';

/** The ghazal page's foot carries «تعبیر غزل» (DESIGN § Foot), so every
 *  state that redraws or shares first takes that step — the way a reader does. */
async function turnToFaal(page) {
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await page.waitForSelector('.reading[data-view="faal"]');
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
);

/** The corpus's longest ghazal: the overflow state is about a field that scrolls. */
const LONGEST = snapshot.records.reduce(
  (best, record, index) =>
    record.ghazal.couplets.length > snapshot.records[best].ghazal.couplets.length ? index : best,
  0,
);

/** Pin the draw through the adapter's only input, so a state is reproducible. */
async function pinLongest(page) {
  await page.addInitScript(
    ({ index, count }) => {
      Math.random = () => (index + 0.5) / count;
    },
    { index: LONGEST, count: snapshot.records.length },
  );
}

/**
 * The draw seam documented in `src/corpus/fixtures.ts`: a held promise for the
 * loading state, a canonical failure for the two error states. Read at draw
 * time by the adapter, so it stages the product's own paths.
 */
async function installSeam(page, options = {}) {
  await page.addInitScript((initial) => {
    const state = {
      failLeft: initial.failLeft ?? 0,
      failCode: initial.failCode ?? 'no_ghazal',
      holdMs: initial.holdMs ?? 0,
    };
    window.__a11ySeam = state;
    window.__faalDraw = (drawOptions) => {
      if (state.failLeft > 0) {
        state.failLeft -= 1;
        return { fail: state.failCode };
      }
      if (state.holdMs > 0) {
        const signal = drawOptions?.signal;
        return new Promise((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve(undefined);
          };
          const timer = setTimeout(finish, state.holdMs);
          signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              finish();
            },
            { once: true },
          );
        });
      }
      return undefined;
    };
  }, options);
}

async function openDoorway(page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.waitForSelector('.doorway__open');
}

/** Tap the book, then take the shortest way onto the page. */
async function enterReading(page) {
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await page.waitForSelector('.page__field');
}

const states = [];

/**
 * One state: the setup that reaches it and one or more axe runs (a couple of
 * states share a page load because they follow each other naturally, e.g.
 * preparing → revealing → settled). Every state runs at both viewports U9
 * names; only `narrow window` overrides, because its viewport *is* the
 * state.
 */
function state(name, run, viewports = [PHONE, DESKTOP]) {
  states.push({ name, run, viewports });
}

// --- Screen A -------------------------------------------------------------

state('doorway idle', async (page, check) => {
  await openDoorway(page);
  await check();
});

state('doorway loading', async (page, check) => {
  // A draw held open is the real slow-network path into the 400 ms state; the
  // layer is already on screen with «رد کردن», and the target is disabled.
  await installSeam(page, { holdMs: 8_000 });
  await openDoorway(page);
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForSelector('[data-phase="loading"]', { state: 'attached' });
  await check();
});

state('cinematic (skip visible)', async (page, check) => {
  await openDoorway(page);
  await page.getByRole('button', { name: OPEN }).click();
  // `.app` is a bare wrapper whose only child is the fixed cinematic layer, so
  // it has no box of its own: the phase is asserted attached, and the clip that
  // is on screen is what has to be visible.
  await page.waitForSelector('[data-phase="clip"]', { state: 'attached', timeout: 20_000 });
  await page.waitForSelector('.cinematic__video[data-active="true"]', { timeout: 20_000 });
  await check();
});

state('screen A error', async (page, check) => {
  await installSeam(page, { failLeft: 1, failCode: 'no_ghazal' });
  await openDoorway(page);
  await page.getByRole('button', { name: OPEN }).click();
  await page.waitForSelector('.doorway__failure');
  await check();
});

// --- Screen C -------------------------------------------------------------

state('reading (preparing → revealing → settled)', async (page, check) => {
  await pinLongest(page);
  // The still is held for a moment so the gate is late and `preparing` is
  // observable at all; the reveal itself then runs on its own schedule.
  await page.route('**/page-still.jpg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_400));
    await route.continue().catch(() => undefined);
  });
  await openDoorway(page);
  await enterReading(page);

  await page.waitForSelector('.reading[data-reveal="preparing"]');
  await check('reading preparing');

  await page.waitForSelector('.reading[data-reveal="revealing"]', { timeout: 30_000 });
  await check('reading revealing');

  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await check('reading settled');

  // `overflow`: the field scrolls, and the reader's scroll spends the hint.
  await page.evaluate(() => {
    const field = document.querySelector('.page__field');
    field.scrollTop = field.scrollHeight;
  });
  await page.waitForSelector('.page__controls');
  await check('reading overflow (scrolled to foot)');
});

state('reading فال', async (page, check) => {
  await pinLongest(page);
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await check();
});

state('reading فال (invitation)', async (page, check) => {
  await page.addInitScript(() => {
    window.__faalInviteDelayMs = 300;
  });
  await pinLongest(page);
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.waitForSelector('.invite');
  await check();
});

state('narrow window', async (page, check) => {
  await pinLongest(page);
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.page__portrait', { state: 'visible' });
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await check();
}, [NARROW]);

state('screen C error', async (page, check) => {
  await installSeam(page, {});
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });

  await page.evaluate(() => {
    window.__a11ySeam.failLeft = 1;
    window.__a11ySeam.failCode = 'no_ghazal';
  });
  await turnToFaal(page);
  await page.getByRole('button', { name: REDRAW }).click();
  await page.waitForSelector('.page__failure');
  await check();
});

// --- Screen D -------------------------------------------------------------

/** Screen D's `fonts`: the platform's own promise is what the save waits for.
 *  The promise is held after the page has revealed (the page's own gate needs
 *  the real one) and before the sheet opens. */
state('sheet fonts', async (page, check) => {
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.evaluate(() => {
    const gate = { release: () => {} };
    const pending = new Promise((resolve) => {
      gate.release = () => resolve();
    });
    Object.defineProperty(document.fonts, 'ready', { configurable: true, get: () => pending });
    window.__a11yFonts = gate;
  });
  await page.getByRole('button', { name: SHARE }).click();
  await page.waitForSelector('.sheet[data-state="fonts"]');
  await check();
});

state('sheet ready', async (page, check) => {
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.getByRole('button', { name: SHARE }).click();
  await page.waitForSelector('.sheet__preview[data-preview="ready"]', { timeout: 20_000 });
  await check();
});

state('sheet rendering', async (page, check) => {
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.getByRole('button', { name: SHARE }).click();
  await page.waitForSelector('.sheet__preview[data-preview="ready"]', { timeout: 20_000 });

  await page.getByRole('radio', { name: 'نیمه‌شب' }).check();
  await page.waitForSelector('.sheet__preview[data-preview="ready"]', { timeout: 20_000 });
  await page.route('**/celestial-bg.jpg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 6_000));
    await route.continue().catch(() => undefined);
  });
  await page.getByRole('radio', { name: 'آسمانی' }).check();
  await page.waitForSelector('.sheet__preview[data-preview="rendering"]');
  await check();
});

state('sheet done', async (page, check) => {
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.getByRole('button', { name: SHARE }).click();
  await page.waitForSelector('.sheet__preview[data-preview="ready"]', { timeout: 20_000 });
  await page.getByRole('button', { name: /ذخیرهٔ/ }).click();
  await page.waitForSelector('.sheet[data-state="done"]', { timeout: 20_000 });
  await check();
});

state('sheet failed', async (page, check) => {
  await openDoorway(page);
  await enterReading(page);
  await page.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30_000 });
  await turnToFaal(page);
  await page.getByRole('button', { name: SHARE }).click();
  await page.waitForSelector('.sheet__preview[data-preview="ready"]', { timeout: 20_000 });

  await page.evaluate(() => {
    window.__faalShare.download = () => Promise.reject(new Error('a11y staged save failure'));
  });
  await page.getByRole('button', { name: /ذخیرهٔ/ }).click();
  await page.waitForSelector('.sheet__failure');
  await check();
});

// --- the run --------------------------------------------------------------

function label(viewport) {
  return `${viewport.width}×${viewport.height}`;
}

/**
 * axe's `incomplete` bucket is not a pass and not a defect: it is the checks axe
 * could not decide on its own. One entry in this app is expected and is the
 * product's own design — the poem is set on the supplied photograph, so axe
 * cannot sample the paper behind a couplet ("element contains an image node").
 * The pair it cannot measure is computed in DESIGN.md § Contrast and holds at
 * 11.06:1; the count is reported here so an unexpected entry is visible, and
 * anything else it finds is printed by rule and node.
 */
function noteIncomplete(name, where, result) {
  for (const entry of result.incomplete ?? []) {
    const ours =
      entry.id === 'color-contrast' &&
      entry.nodes.every((node) => (node.any[0]?.message ?? '').includes('image node'));
    const detail = `${entry.id} (${entry.nodes.length} ${entry.nodes.length === 1 ? 'node' : 'nodes'})`;
    console.log(
      ours
        ? `        · ${detail} over the still's photograph — axe cannot sample a JPEG`
        : `        ? ${detail} undecided in ${name} @ ${where}`,
    );
  }
}

function report(name, viewport, result) {
  const where = label(viewport).padStart(9);
  const violations = result.violations ?? [];
  if (violations.length === 0) {
    console.log(`  ok    ${where}  ${name}`);
    noteIncomplete(name, where, result);
    return [];
  }
  console.log(`  FAIL  ${where}  ${name}`);
  for (const violation of violations) {
    const nodes = violation.nodes.length;
    console.log(
      `        ${violation.id}  (${nodes} ${nodes === 1 ? 'node' : 'nodes'}, ${violation.impact})`,
    );
    for (const node of violation.nodes.slice(0, 3)) {
      console.log(`          ${node.target.join(' ')}`);
    }
  }
  return violations.map((violation) => ({ name, where, violation }));
}

async function analyze(page) {
  let builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  for (const { id } of EXCLUDED) builder = builder.disableRules(id);
  return builder.analyze();
}

async function main() {
  let preview;
  try {
    preview = await startPreview();
  } catch (reason) {
    console.error(`a11y: ${reason.message ?? reason}`);
    return 1;
  }

  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
  } catch (reason) {
    preview.stop();
    console.error(`a11y: no Chrome to drive (${reason.message ?? reason})`);
    return 1;
  }

  const failures = [];
  const unreachable = [];
  let runs = 0;
  let stateRuns = 0;

  console.log(`a11y: axe ${AXE_TAGS.join(', ')} against ${preview.origin}/ (production CSP)`);
  console.log(`      ${states.length} states; excluded rules: ${EXCLUDED.length ? EXCLUDED.map((rule) => rule.id).join(', ') : 'none'}`);
  console.log('');

  try {
    for (const entry of states) {
      for (const viewport of entry.viewports) {
        console.log(`  ---   ${label(viewport).padStart(9)}  ${entry.name}`);
        const context = await browser.newContext({
          viewport,
          baseURL: preview.origin,
          acceptDownloads: true,
        });
        const page = await context.newPage();
        let current = entry.name;
        try {
          await entry.run(page, async (name) => {
            current = name ?? entry.name;
            const result = await analyze(page);
            runs += 1;
            failures.push(...report(current, viewport, result));
          });
          stateRuns += 1;
        } catch (reason) {
          stateRuns += 1;
          unreachable.push({ name: entry.name, viewport, reason });
          console.log(`  FAIL  ${label(viewport).padStart(9)}  ${entry.name}`);
          console.log(`        unreachable: ${String(reason?.message ?? reason).split('\n')[0]}`);
        } finally {
          await context.close().catch(() => undefined);
        }
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
    preview.stop();
  }

  console.log('');
  if (failures.length === 0 && unreachable.length === 0) {
    console.log(`a11y: ${runs} axe runs, 0 violations, ${stateRuns} state runs reached`);
    return 0;
  }
  console.log(
    `a11y: ${runs} axe runs, ${failures.length} violation${failures.length === 1 ? '' : 's'} ` +
      `across ${new Set(failures.map((failure) => `${failure.name} ${failure.where}`)).size} state runs, ` +
      `${unreachable.length} unreachable state run${unreachable.length === 1 ? '' : 's'}`,
  );
  return 1;
}

process.exitCode = await main();
