// The entry surface — the door says what it is, and the one page behind it.
//
// The app became the site on 2026-12-20, so a visitor from search meets the shut
// book cold. This spec holds the decision that followed: the door keeps the
// explainer as real body copy in the server-rendered HTML (not a poster and a
// tap hint), and «درباره‌ی فال حافظ» is a quiet link that leaves for it instead of
// opening the book. It also holds the explainer's own contract: indexable,
// self-canonical, one h1, and one way back to the door.

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from 'playwright/test';

const ABOUT = 'درباره‌ی فال حافظ';
const OPEN = 'گشودن دیوان';

test('the door carries one quiet link to the explainer', async ({ page }) => {
  await page.goto('/');

  // The link is in the HTML the crawler reads, before any hydration.
  const html = await page.request.get('/');
  const body = await html.text();
  expect(body).toContain(`href="/درباره/"`);
  expect(body).toContain(ABOUT);

  // It is painted on the shut book, not hidden.
  await expect(page.locator('.doorway__about')).toBeVisible();
  await expect(page.locator('.doorway__about')).toHaveText(ABOUT);

  // The book is still the first Tab stop; the quiet links follow without
  // stealing the tap surface.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('doorway__open');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('doorway__about');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('doorway__ghazals');

  // A tap on the link goes to the explainer, not into the draw.
  await page.getByRole('link', { name: ABOUT }).click();
  await expect.poll(() => decodeURIComponent(page.url())).toContain('/درباره/');
  await expect(page.locator('h1')).toHaveText('فال حافظ چگونه گرفته می‌شود');
  await expect(page.locator('.doorway')).toHaveCount(0);
});

test('the explainer is indexable, self-canonical and returns to the door', async ({ page }) => {
  const response = await page.goto('/درباره/');
  expect(response?.status()).toBe(200);

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /index,\s*follow/,
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://faal.navidam.ir/درباره/',
  );
  await expect(page.locator('h1')).toHaveCount(1);

  // The text a reader needs is real text: the mechanism, the provenance, and
  // the refusal to remember.
  await expect(page.getByRole('heading', { name: 'متن غزل‌ها از کجاست' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'چه چیزی ذخیره می‌شود؟' })).toBeVisible();
  await expect(page.getByText('تصحیح گنجور')).toBeVisible();

  // One way back, keyboard reachable, and it lands on the door.
  await page.getByRole('link', { name: 'بازگشت به دیوان' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await expect(page.getByRole('button', { name: OPEN })).toBeVisible();
});

test('no third-party request, no CSP violation on either page', async ({ page }) => {
  const violations: string[] = [];
  const foreign: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname !== '127.0.0.1') foreign.push(url.hostname);
  });

  await page.goto('/');
  await page.getByRole('link', { name: ABOUT }).click();
  await expect(page.locator('h1')).toBeVisible();
  await page.getByRole('link', { name: 'بازگشت به دیوان' }).click();
  await expect(page.getByRole('button', { name: OPEN })).toBeVisible();

  expect(violations, 'console errors').toEqual([]);
  expect(foreign, 'third-party hosts').toEqual([]);
});

test('axe: the door and the explainer carry no violation', async ({ page }) => {
  for (const path of ['/', '/درباره/']) {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      `axe on ${path}`,
    ).toEqual([]);
  }
});
