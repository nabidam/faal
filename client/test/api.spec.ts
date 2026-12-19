// The api e2e — KJ1 and KJ2 through the real service (002-server U1).
//
// Only `make verify-server` exports `FAAL_API_ORIGIN`: `scripts/verify_server.py`
// starts `uv run uvicorn server.app:app` on an ephemeral port with the committed
// corpus, `scripts/preview.py` proxies `/api/v1/*` to it with the production
// headers, and the Playwright config builds the app with `PUBLIC_CORPUS=http` in
// that mode. So the browser's draw leaves the page and comes back from the 168
// committed records — not the 30 fixtures.
//
// Without the env (`make verify-app`, `npm run test:e2e`) the default build draws
// from fixtures and there is no service to reach; the spec skips out loud rather
// than pretending to prove the wire.
//
// What it holds: one same-origin `GET /api/v1/draw` per draw and redraw, 200 with
// `Cache-Control: no-store`, every drawn record whole and from the committed
// corpus, «فال دوباره» sending the displayed number as `exclude`, a number above
// the fixtures' range appearing (the pool grew without the app changing), no URL
// change, no fixture JSON in the network log, no CSP violation, no console error.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

const CLIENT = fileURLToPath(new URL('..', import.meta.url));

interface CorpusRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
  };
  faal: { text: string; reviewed: string };
}

const snapshot = JSON.parse(
  readFileSync(resolve(CLIENT, '../server/corpus.json'), 'utf8'),
) as { schema: number; corpus: string; records: CorpusRecord[] };

const SERVICE = process.env.FAAL_API_ORIGIN;

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const INTERPRET = 'تعبیر فال';
const REDRAW = 'فال دوباره';

// The fixtures build ships 30 records whose highest number is 32; a draw above
// it can only come from the served corpus.
const FIXTURE_CEILING = 32;
const REDRAWS = 12;

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const faDigits = (value: number | string) => String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

interface Wire {
  console: string[];
  violations: string[];
  failed: string[];
  fixtures: string[];
  navigations: number;
  draws: { url: string; at: number }[];
  responses: { url: string; status: number; cacheControl: string | null }[];
}

/** Record what the browser sees: the wire, the policy, and the document. */
async function watch(page: Page): Promise<Wire> {
  const wire: Wire = {
    console: [],
    violations: [],
    failed: [],
    fixtures: [],
    navigations: 0,
    draws: [],
    responses: [],
  };

  await page.addInitScript(() => {
    const store = window as unknown as { __violations: string[] };
    store.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  page.on('console', (message) => {
    if (message.type() === 'error') wire.console.push(message.text());
  });
  page.on('pageerror', (error) => wire.console.push(String(error)));
  page.on('requestfailed', (request) => {
    wire.failed.push(`${request.url()} ${request.failure()?.errorText ?? ''}`);
  });
  page.on('request', (request) => {
    if (request.url().includes('corpus.json')) wire.fixtures.push(request.url());
    if (request.url().includes('/api/v1/draw')) wire.draws.push({ url: request.url(), at: Date.now() });
  });
  page.on('response', (response) => {
    if (response.url().includes('/api/v1/draw')) {
      wire.responses.push({
        url: response.url(),
        status: response.status(),
        cacheControl: response.headers()['cache-control'] ?? null,
      });
    }
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) wire.navigations += 1;
  });

  return wire;
}

/** Open the book and skip the cinematic, landing on the ghazal page. */
async function openBook(page: Page) {
  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
}

/** The ghazal number on the folio, as a Latin integer. */
async function drawnNumber(page: Page): Promise<number> {
  const text = (await page.locator('.page__number').textContent()) ?? '';
  const latin = text.replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)));
  const match = latin.match(/\d+/);
  if (!match) throw new Error(`no number on the folio: ${text}`);
  return Number(match[0]);
}

/** The one committed record whose every couplet is on the page. */
async function recordOnPage(page: Page): Promise<CorpusRecord> {
  const text = (await page.locator('[data-phase="reading"]').textContent()) ?? '';
  const matched = snapshot.records.filter((record) =>
    record.ghazal.couplets.every(
      (couplet) => text.includes(couplet.first) && text.includes(couplet.second),
    ),
  );
  expect(matched, 'exactly one committed record is on the page').toHaveLength(1);
  return matched[0];
}

async function expectQuiet(page: Page, wire: Wire, origin: string) {
  wire.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  expect(wire.violations, 'CSP violations').toEqual([]);
  expect(wire.console, 'console errors').toEqual([]);
  expect(wire.failed, 'failed requests').toEqual([]);
  expect(wire.fixtures, 'no fixture JSON leaves the bundle').toEqual([]);
  expect(wire.draws.every((draw) => draw.url.startsWith(origin)), 'same origin only').toBe(true);
}

test('KJ1–KJ2: the app draws from the real corpus and redraws with exclude', async ({ page }) => {
  test.skip(!SERVICE, 'needs make verify-server: the draw service is not running');

  const wire = await watch(page);
  await openBook(page);
  const href = page.url();
  const origin = new URL(href).origin;

  // KJ1 — the draw left the browser: one same-origin request, 200, no-store.
  await expect.poll(() => wire.responses.length).toBeGreaterThan(0);
  expect(wire.draws, 'one draw, no fixture fallback').toHaveLength(1);
  expect(wire.responses[0].status).toBe(200);
  expect(wire.responses[0].cacheControl).toContain('no-store');

  // The whole record is the committed corpus record, and the folio carries it.
  const first = await recordOnPage(page);
  expect(snapshot.records.length, 'the served pool is the 168 committed records').toBe(168);
  expect(snapshot.records.map((record) => record.ghazal.number)).toContain(first.ghazal.number);
  await expect(page.locator('h1')).toContainText(faDigits(first.ghazal.number));
  await expect(page.locator('.couplet')).toHaveCount(first.ghazal.couplets.length);

  // KJ2 — «فال دوباره» is one request carrying the displayed number as exclude,
  // and it lands on a different number without a reload. Repeat until a number
  // above the fixtures' range proves the pool grew.
  let sawBeyondFixtures = first.ghazal.number > FIXTURE_CEILING;

  for (let turn = 0; turn < REDRAWS && !sawBeyondFixtures; turn += 1) {
    const before = await drawnNumber(page);
    await page.getByRole('button', { name: INTERPRET }).click();
    const sent = wire.draws.length;

    await page.getByRole('button', { name: REDRAW }).click();
    await expect.poll(() => wire.draws.length, { timeout: 10_000 }).toBe(sent + 1);
    await expect.poll(() => drawnNumber(page)).not.toBe(before);

    const request = wire.draws[wire.draws.length - 1];
    expect(request.url, `redraw ${turn + 1} carries exclude`).toContain(`exclude=${before}`);
    const response = wire.responses[wire.responses.length - 1];
    expect(response.status).toBe(200);
    expect(response.cacheControl).toContain('no-store');

    const drawn = await recordOnPage(page);
    expect(drawn.ghazal.number).not.toBe(before);
    expect(snapshot.records.map((record) => record.ghazal.number)).toContain(drawn.ghazal.number);
    await expect(page.locator('h1')).toContainText(faDigits(drawn.ghazal.number));
    sawBeyondFixtures ||= drawn.ghazal.number > FIXTURE_CEILING;
  }

  expect(
    sawBeyondFixtures,
    'a number above the fixtures appeared, so the draw is the served pool',
  ).toBe(true);

  // Nothing in the URL, one document, and nothing left in the console.
  expect(page.url()).toBe(href);
  expect(wire.navigations, 'one document, no reload').toBe(1);
  await expectQuiet(page, wire, origin);
});
