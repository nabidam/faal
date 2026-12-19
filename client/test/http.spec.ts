// U8 e2e — the app working over HTTP, end to end.
//
// This spec is self-contained on purpose: it builds a second copy of the app
// with `PUBLIC_CORPUS=http` into `client/dist-http/`, starts its own server on a
// free port, and serves **the built app and `/api/v1/draw` from that one
// origin** with the production CSP — `connect-src 'self'` allows nothing else.
// The global `webServer` (preview at :4321, fixtures build) is not touched.
//
// It asserts what only the wire can prove (PLAN § 3, R12):
//
// - a draw over HTTP renders a real, whole record, and «فال دوباره» sends the
//   displayed number as `exclude`;
// - `503` retries once and then shows the calm sentence + «تلاش دوباره», with
//   no unhandled rejection, no console error and no CSP violation;
// - `429` retries once, honouring `Retry-After` (the gap between the two
//   requests is measured, and the surface publishes `data-retry-wait`);
// - a 200 record without `faal.reviewed` never paints a page.
//
// The mock's faults are switched in-process through the server state (see
// test/support/mock-api.mjs); every fault is reset to healthy between tests.

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';
import { mockState } from './support/mock-api.mjs';
import { startHttpApp } from './support/http-app.mjs';

const run = promisify(execFile);

const CLIENT = fileURLToPath(new URL('..', import.meta.url));
const DIST = resolve(CLIENT, 'dist-http');

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const REDRAW = 'فال دوباره';
const RETRY = 'تلاش دوباره';

const UNAVAILABLE = 'فال نیامد. دوباره بکوشید.';
const CONTRACT = 'فال این بار درست نیامد. دوباره بکوشید.';

interface FixtureRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
  };
  faal: { text: string; reviewed: string };
}

const snapshot = JSON.parse(
  readFileSync(resolve(CLIENT, 'src/fixtures/corpus.json'), 'utf8'),
) as { records: FixtureRecord[] };

interface Wire {
  console: string[];
  violations: string[];
  rejections: string[];
  draws: { url: string; at: number }[];
  responses: { url: string; status: number; cacheControl: string | null; retryAfter: string | null }[];
}

interface Server {
  origin: string;
  state: ReturnType<typeof mockState>;
  close(): Promise<void>;
}

let server: Server;
let origin = '';

test.beforeAll(async () => {
  // A build of the same app, one mode over. Separate outDir: the fixtures build
  // that the rest of the suite reads in `client/dist/` stays untouched.
  await run('npm', ['run', 'build', '--', '--outDir', 'dist-http'], {
    cwd: CLIENT,
    env: { ...process.env, PUBLIC_CORPUS: 'http' },
  });

  server = (await startHttpApp({ dist: DIST, state: mockState() })) as Server;
  origin = server.origin;
});

test.afterAll(async () => {
  await server?.close();
  await rm(DIST, { recursive: true, force: true });
});

/** Console, CSP, unhandled rejections and the wire, watched from before boot. */
async function watch(page: Page): Promise<Wire> {
  const wire: Wire = { console: [], violations: [], rejections: [], draws: [], responses: [] };

  await page.addInitScript(() => {
    const store = window as unknown as {
      __violations: string[];
      __rejections: string[];
    };
    store.__violations = [];
    store.__rejections = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
    window.addEventListener('unhandledrejection', (event) => {
      store.__rejections.push(String(event.reason));
    });
  });

  page.on('console', (message) => {
    if (message.type() === 'error') wire.console.push(message.text());
  });
  page.on('pageerror', (error) => wire.console.push(String(error)));
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/draw')) {
      wire.draws.push({ url: request.url(), at: Date.now() });
    }
  });
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/draw')) {
      wire.responses.push({
        url: response.url(),
        status: response.status(),
        cacheControl: response.headers()['cache-control'] ?? null,
        retryAfter: response.headers()['retry-after'] ?? null,
      });
    }
  });

  return wire;
}

/** Reset every fault the mock knows; each test starts from the healthy wire. */
function healthy() {
  Object.assign(server.state, {
    fail: 'none',
    failLeft: Infinity,
    delayMs: 0,
    retryAfter: null,
  });
}

async function openBook(page: Page) {
  await page.goto(`${origin}/app/`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
}

async function expectQuiet(page: Page, wire: Wire) {
  wire.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  wire.rejections = await page.evaluate(
    () => (window as unknown as { __rejections?: string[] }).__rejections ?? [],
  );
  expect(wire.violations, 'CSP violations').toEqual([]);
  expect(wire.rejections, 'unhandled rejections').toEqual([]);
  // Chromium logs every non-2xx response as a resource line of its own; that is
  // the browser's network log, not the app speaking. An application error (or an
  // uncaught exception) still fails here — R12 is about the console staying free
  // of unhandled rejections, not about hiding the status the mock sent.
  const appConsole = wire.console.filter(
    (line) => !/^Failed to load resource: the server responded with a status of \d+/.test(line),
  );
  expect(appConsole, 'console errors').toEqual([]);
  // One origin only: the CSP allows nothing else and the app asks for nothing else.
  expect(wire.draws.every((draw) => draw.url.startsWith(origin))).toBe(true);
}

test('a draw over HTTP renders a real record and «فال دوباره» excludes it', async ({ page }) => {
  healthy();
  const wire = await watch(page);
  await openBook(page);
  await page.getByRole('button', { name: SKIP }).click();
  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();

  // The draw crossed the wire: 200, no-store, one origin.
  await expect.poll(() => wire.responses.length).toBeGreaterThan(0);
  expect(wire.responses[0].status).toBe(200);
  expect(wire.responses[0].cacheControl).toContain('no-store');

  // Exactly one fixture record is on the page, whole.
  const text = (await page.locator('[data-phase="reading"]').textContent()) ?? '';
  const matched = snapshot.records.filter((record) =>
    record.ghazal.couplets.every(
      (couplet) => text.includes(couplet.first) && text.includes(couplet.second),
    ),
  );
  expect(matched, 'one whole fixture record on the page').toHaveLength(1);
  await expect(page.locator('.couplet')).toHaveCount(matched[0].ghazal.couplets.length);

  // «فال دوباره» asks the server not to return what the reader is looking at.
  // It lives on the فال page; the ghazal page's foot carries only «تعبیر فال».
  const numberText = page.locator('.page__number');
  const before = await numberText.textContent();
  await page.getByRole('button', { name: 'تعبیر فال' }).click();
  await page.getByRole('button', { name: REDRAW }).click();
  await expect.poll(() => numberText.textContent()).not.toBe(before);

  const last = wire.draws[wire.draws.length - 1];
  expect(last.url, 'the redraw carries exclude').toContain(
    `exclude=${matched[0].ghazal.number}`,
  );

  await expectQuiet(page, wire);
});

test('R12: HTTP 503 shows the calm sentence and «تلاش دوباره»', async ({ page }) => {
  healthy();
  Object.assign(server.state, { fail: 'unavailable' });

  const wire = await watch(page);
  await openBook(page);

  await expect(page.getByRole('alert')).toHaveText(UNAVAILABLE);
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();

  // The book stays shut: no page, no cinematic, no video, no half record.
  await expect(page.locator('.page')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'غزل' })).toHaveCount(0);
  await expect(page.locator('.cinematic')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);

  // `unavailable` retried exactly once after the 1.5 s default.
  await expect(page.locator('.app')).toHaveAttribute('data-retry', '1');
  await expect(page.locator('.app')).toHaveAttribute('data-retry-wait', '1500');
  expect(wire.draws, 'one draw, one retry — no more').toHaveLength(2);
  expect(wire.draws[1].at - wire.draws[0].at).toBeGreaterThanOrEqual(1_400);

  await expectQuiet(page, wire);
});

test('HTTP 429 retries once, honouring Retry-After', async ({ page }) => {
  healthy();
  // The first request is rate limited with a one-second Retry-After; the retry
  // (the same draw, as the island owns the wait) gets the real record.
  Object.assign(server.state, { fail: 'rate_limited', failLeft: 1, retryAfter: 1 });

  const wire = await watch(page);
  await openBook(page);

  await expect.poll(() => wire.draws.length, { timeout: 10_000 }).toBe(2);
  expect(wire.responses[0].status).toBe(429);
  expect(wire.responses[0].retryAfter).toBe('1');
  expect(wire.draws[1].at - wire.draws[0].at, 'the wait honoured Retry-After').toBeGreaterThanOrEqual(
    950,
  );

  // The retry landed; skip the cinematic and read the record.
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-retry', '1');
  await expect(page.locator('.app')).toHaveAttribute('data-retry-wait', '1000');

  await expectQuiet(page, wire);
});

test('R6/R12: an HTTP record without reviewed never paints a page', async ({ page }) => {
  healthy();
  Object.assign(server.state, { fail: 'contract' });

  const wire = await watch(page);
  await openBook(page);

  await expect(page.getByRole('alert')).toHaveText(CONTRACT);
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
  await expect(page.locator('.page')).toHaveCount(0);
  await expect(page.locator('.cinematic')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);

  // `contract` is not retried automatically: one request, then the sentence.
  expect(wire.draws).toHaveLength(1);

  await expectQuiet(page, wire);
});
