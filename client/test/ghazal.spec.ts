// Per-ghazal reading pages (`/ghazal/<n>/`) and index (`/ghazals/`).
//
// Verifies the clean separation from the Faal draw ritual on `/`:
// - `/ghazals/` lists all published ghazals with links to ASCII `/ghazal/<n>/` URLs.
// - `/ghazal/1/` renders the full poem AND its reviewed «تعبیر غزل» directly in
//   initial HTML (crawlable without JS), with no ritual draw chrome.
// - Audio trigger and share/export studio work identically on ghazal pages,
//   fetching `/data/ghazals/<n>.json` lazily only when Share is opened.
// - Zero CSP violations, zero console errors, zero third-party requests, axe clean,
//   and no horizontal overflow at 320px.

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from 'playwright/test';

test('ghazals index is crawlable, self-canonical and links to ASCII ghazal URLs', async ({ page }) => {
  const response = await page.goto('/ghazals/');
  expect(response?.status()).toBe(200);

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index,\s*follow/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://faal.navidam.ir/ghazals/',
  );
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('.ghazals-list__link').first()).toHaveAttribute('href', '/ghazal/1/');

  await page.locator('.ghazals-list__link').first().click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/ghazal/1/');
  await expect(page.locator('h1')).toHaveText('غزل شمارهٔ ۱');
});

test('ghazal reading page renders poem and faal in HTML and is distinct from draw ritual', async ({ page }) => {
  const requests: string[] = [];
  const violations: string[] = [];
  const errors: string[] = [];
  const foreign: string[] = [];

  await page.addInitScript(() => {
    const store = window as unknown as { __violations: string[] };
    store.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    requests.push(request.url());
    const url = new URL(request.url());
    if (url.hostname !== '127.0.0.1') foreign.push(url.hostname);
  });

  // Check initial HTML directly (no JS required for poem or faal).
  const raw = await page.request.get('/ghazal/1/');
  expect(raw.status()).toBe(200);
  const html = await raw.text();
  expect(html).toContain('تعبیر غزل');
  expect(html).toContain('ای صاحب فال');

  await page.goto('/ghazal/1/');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://faal.navidam.ir/ghazal/1/',
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index,\s*follow/);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('.ghazal-couplet').first()).toBeVisible();
  await expect(page.locator('.ghazal-faal__text')).toBeVisible();

  // Distinct from the opening-book draw ritual.
  await expect(page.locator('.doorway')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'فال دوباره' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'بستن کتاب' })).toHaveCount(0);

  // Zero data JSON fetched on initial load.
  expect(requests.filter((u) => u.includes('/data/ghazals/'))).toEqual([]);

  // Opening the share/export studio lazily loads `/data/ghazals/1.json` and renders a preview.
  await page.getByRole('button', { name: 'ساخت تصویر فال' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(() => requests.some((u) => u.includes('/data/ghazals/1.json'))).toBe(true);
  await expect(page.locator('.sheet__card')).toBeVisible();
  await page.getByRole('button', { name: 'بستن' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Valid JSON-LD with CreativeWork.
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  const parsed = JSON.parse(ld ?? '{}') as { '@graph': { '@type': string }[] };
  expect(parsed['@graph'].some((n) => n['@type'] === 'CreativeWork')).toBe(true);

  violations.push(
    ...(await page.evaluate(() => (window as unknown as { __violations?: string[] }).__violations ?? [])),
  );
  expect(violations, 'CSP violations').toEqual([]);
  expect(errors, 'console errors').toEqual([]);
  expect(foreign, 'third-party hosts').toEqual([]);
});

test('ghazal index and reading page have no horizontal overflow at 320px and pass axe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/ghazals/', '/ghazal/1/']) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow, `no horizontal overflow on ${path}`).toBe(false);

    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.length}`),
      `axe on ${path}`,
    ).toEqual([]);
  }
});
