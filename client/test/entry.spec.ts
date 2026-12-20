// The entry surface — the door says what it is, and the one page behind it.
//
// The app became the site on 2026-12-20, so a visitor from search meets the shut
// book cold. This spec holds the two things that decision added: the promise is
// real body copy in the server-rendered HTML (not a poster and a tap hint), and
// «دربارهٔ فال» is a quiet link that leaves for the explainer instead of opening
// the book. It also holds the explainer's own contract: indexable, self-
// canonical, one h1, and one way back to the door.

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from 'playwright/test';

const OFFER = 'یک فال کامل؛ یک غزل از حافظ با تعبیرش، نه حسابی، نه دفتری که بماند';
const ABOUT = 'دربارهٔ فال';
const OPEN = 'گشودن دیوان';

test('the door carries the promise as body copy and one quiet link', async ({ page }) => {
  await page.goto('/');

  // The sentence is in the HTML the crawler reads, before any hydration.
  const html = await page.request.get('/');
  const body = await html.text();
  expect(body).toContain(OFFER);
  expect(body).toContain(`href="/درباره/"`);

  // It is painted on the shut book, not hidden.
  await expect(page.locator('.doorway__offer')).toBeVisible();
  await expect(page.locator('.doorway__offer')).toHaveText(OFFER);

  // The book is still the first Tab stop; the link is the second and does not
  // steal the tap surface.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('doorway__open');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('doorway__about');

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
  await expect(page.getByRole('heading', { name: 'متن از کجاست' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'چه چیزی نگه داشته نمی‌شود' })).toBeVisible();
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
