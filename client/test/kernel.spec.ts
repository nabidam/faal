// Kernel e2e — the journey KJ1 to KJ3, written once and run on every unit.
//
// It is deliberately an assertion about the *visitor's* surface, not about the
// implementation: the book is on screen and nothing is fetching video; the tap
// starts a clip and offers a way out; either path lands on a page that carries
// one whole fixture ghazal and its فال. Along the way it holds the promises
// that are cheap to break and expensive to notice — no CSP violation, no
// console error, no failed request, no URL change, no storage, and an indexable page.
//
// Everything runs at 390×844, the kernel journey's phone.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

interface FixtureRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
    attribution: { edition: string; url: string };
  };
  faal: { text: string; source: 'recovered' | 'authored' };
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { records: FixtureRecord[] };

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const HEADING = 'نیت کن';
const INTENT = 'برای گشودن دیوان، هر جای صفحه را لمس کن';

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const faDigits = (value: number | string) => String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

interface Probe {
  console: string[];
  violations: string[];
  failed: string[];
  clips: string[];
  stills: string[];
}

/** Record every promise the app makes about the network and the document. */
async function probe(page: Page): Promise<Probe> {
  const result: Probe = { console: [], violations: [], failed: [], clips: [], stills: [] };

  await page.addInitScript(() => {
    const store = window as unknown as { __violations: string[] };
    store.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  page.on('console', (message) => {
    if (message.type() === 'error') result.console.push(message.text());
  });
  page.on('pageerror', (error) => result.console.push(String(error)));
  page.on('requestfailed', (request) => {
    result.failed.push(`${request.url()} ${request.failure()?.errorText ?? ''}`);
  });
  page.on('request', (request) => {
    if (request.url().endsWith('.mp4')) result.clips.push(request.url());
    if (request.url().endsWith('page-still.jpg')) result.stills.push(request.url());
  });

  return result;
}

async function expectQuiet(page: Page, result: Probe) {
  result.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  expect(result.violations, 'CSP violations').toEqual([]);
  expect(result.console, 'console errors').toEqual([]);
  expect(result.failed, 'failed requests').toEqual([]);
}

test('KJ1–KJ3: the closed book opens into one ghazal on the page', async ({ page }) => {
  const watched = await probe(page);

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const href = page.url();

  // KJ1 — the book, one target, nothing fetching video yet (R2).
  const opener = page.getByRole('button', { name: OPEN });
  await expect(opener).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
  await expect(page.getByText(INTENT)).toBeVisible();
  await expect(page.getByRole('region', { name: 'غزل' })).toHaveCount(0);
  expect(watched.clips, 'no .mp4 before the tap').toEqual([]);
  expect(watched.stills, 'the still is requested at the tap, not at load').toEqual([]);

  // KJ2 — the tap starts a clip and offers «رد کردن» within 200 ms (R3).
  await opener.click();
  await expect(page.getByRole('button', { name: SKIP })).toBeVisible({ timeout: 200 });
  await expect.poll(() => watched.clips.length, { timeout: 5_000 }).toBeGreaterThan(0);
  expect(watched.stills.length, 'the still is fetched with the cinematic').toBeGreaterThan(0);

  // KJ3 — the clip ends on its own and the page takes over.
  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible({ timeout: 30_000 });
  expect(await page.locator('video').count(), 'the cinematic is gone').toBe(0);

  // One real record, whole: its number, every couplet, its فال, its foot.
  const text = (await page.locator('[data-phase="reading"]').textContent()) ?? '';
  const drawn = snapshot.records.filter((record) =>
    record.ghazal.couplets.every(
      (couplet) => text.includes(couplet.first) && text.includes(couplet.second),
    ),
  );
  expect(drawn.length, 'exactly one fixture ghazal is on the page').toBe(1);
  const record = drawn[0];

  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toContainText(faDigits(record.ghazal.number));
  await expect(page.locator('.couplet')).toHaveCount(record.ghazal.couplets.length);
  // The ghazal page carries no caption (owner, 2026-12-19): no «متن از گنجور»,
  // no source label, no edition — the foot is «تعبیر فال» and nothing else.
  expect(text).not.toContain('متن از گنجور');
  expect(text).not.toContain('روایت کهن');
  expect(text).not.toContain('ganjoor-');

  // The فال is its own page now (the owner's 2026-12-19 decision): the reader
  // turns the sheet by «تعبیر فال», the ghazal leaves the field and the
  // interpretation takes its place, whole and reachable with the share control.
  await page.getByRole('button', { name: 'تعبیر فال' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(page.locator('.page__faal-text')).toHaveText(record.faal.text);
  await expect(page.locator('.couplet')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'تعبیر فال' })).toBeVisible();

  // R7 — nothing in the URL, nothing in the browser.
  expect(page.url()).toBe(href);
  expect(
    await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
    })),
  ).toEqual({ local: 0, session: 0, cookie: '' });

  // The app is the product: the root must stay indexable.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index, follow/);

  await expectQuiet(page, watched);
});

test('«رد کردن» reaches the page in 400 ms', async ({ page }) => {
  const watched = await probe(page);

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await expect(page.getByRole('button', { name: SKIP })).toBeVisible({ timeout: 200 });

  const elapsed = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const skip = [...document.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === 'رد کردن',
        );
        if (!skip) {
          reject(new Error('skip button is missing'));
          return;
        }
        const started = performance.now();
        skip.click();
        const settle = () => {
          if (document.querySelector('[data-phase="reading"]')) {
            resolve(performance.now() - started);
          } else {
            requestAnimationFrame(settle);
          }
        };
        requestAnimationFrame(settle);
      }),
  );
  expect(elapsed).toBeLessThanOrEqual(400);
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();

  await expectQuiet(page, watched);
});

test('reduced motion goes straight to the page and requests no clip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const watched = await probe(page);

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();

  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  expect(watched.clips, 'reduced motion requests no .mp4').toEqual([]);
  expect(await page.locator('video').count()).toBe(0);

  await expectQuiet(page, watched);
});
