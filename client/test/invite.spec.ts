// The export discovery e2e — the owner's 2026-12-21 pass over «ساخت تصویر».
//
// What this file owns, and why it is not more of `sheet.spec.ts`:
//
// - the ghazal page's one export control says what it makes, carries the real
//   Heritage preview, and still opens the same sheet;
// - the فال page's invitation is a suggestion, not a popup: it waits ten
//   seconds (shortened here through `window.__faalInviteDelayMs`), it is only
//   ever on the فال side, it never opens the sheet by itself, and it appears
//   once per reading session;
// - dismissal is session-only; «دوباره نشان نده» is the one preference written
//   to storage, and only when the card is retired with the box checked;
// - opening the sheet directly is never an opt-out and suppresses the card for
//   the rest of the session.
//
// Every journey uses the app's own controls and the same pinned draw as
// `sheet.spec.ts`; the sheet's templates and modes are asserted, not replaced.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

interface FixtureRecord {
  ghazal: {
    number: number;
    couplets: { first: string; second: string }[];
  };
  faal: { text: string };
}

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { records: FixtureRecord[] };

const PINNED_INDEX = snapshot.records.reduce(
  (best, record, index) =>
    record.ghazal.couplets[0].first.length + record.ghazal.couplets[0].second.length >
    snapshot.records[best].ghazal.couplets[0].first.length +
      snapshot.records[best].ghazal.couplets[0].second.length
      ? index
      : best,
  0,
);
const RECORD = snapshot.records[PINNED_INDEX];

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const REDRAW = 'فال دوباره';
const SHARE = 'ساخت تصویر فال';
const BACK = 'بازگشت به غزل';
const SHEET = 'اشتراک‌گذاری';
const DISMISS = 'بستن پیشنهاد';
const OPTOUT = 'دوباره نشان نده';
const INVITE_TITLE = 'فال قشنگت رو نگه دار';
const INVITE_TEXT = 'به شکل یک تصویر زیبا ذخیره یا به اشتراک بگذار';
const STORAGE_KEY = 'faal.invitation.opt-out';

/** The e2e's own wait: the product's ten seconds, shortened to a test's clock. */
const DELAY_MS = 400;

interface Probe {
  console: string[];
  violations: string[];
  failed: string[];
}

/** Every promise the app makes about the document, watched from before load. */
async function watch(page: Page): Promise<Probe> {
  const probe: Probe = { console: [], violations: [], failed: [] };

  await page.addInitScript(() => {
    const store = window as unknown as { __violations: string[] };
    store.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  page.on('console', (message) => {
    if (message.type() === 'error') probe.console.push(message.text());
  });
  page.on('pageerror', (error) => probe.console.push(String(error)));
  page.on('requestfailed', (request) => {
    if (request.url().endsWith('.mp4') && request.failure()?.errorText.includes('ABORTED')) {
      return;
    }
    probe.failed.push(`${request.url()} ${request.failure()?.errorText ?? ''}`);
  });

  return probe;
}

async function expectQuiet(page: Page, probe: Probe) {
  probe.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  expect(probe.violations, 'CSP violations').toEqual([]);
  expect(probe.console, 'console errors').toEqual([]);
  expect(probe.failed, 'failed requests').toEqual([]);
}

/** Enter the reading state through the skip path, with the draw pinned. */
async function enterReading(
  page: Page,
  viewport = { width: 390, height: 844 },
  delayMs = DELAY_MS,
) {
  await page.setViewportSize(viewport);
  await page.addInitScript(
    ({ index, count, delay }) => {
      Math.random = () => (index + 0.5) / count;
      (window as Window & { __faalInviteDelayMs?: number }).__faalInviteDelayMs = delay;
    },
    { index: PINNED_INDEX, count: snapshot.records.length, delay: delayMs },
  );

  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  // Reduced motion skips the clip and lands straight on the page, so there is
  // no «رد کردن» to take.
  const skip = page.getByRole('button', { name: SKIP });
  if (await skip.count()) await skip.click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 15_000,
  });
}

async function turnToFaal(page: Page) {
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
}

async function expectInvite(page: Page) {
  const invite = page.locator('.invite');
  await expect(invite).toBeVisible({ timeout: 8_000 });
  return invite;
}

test('the ghazal foot names the export, shows the Heritage preview, and opens the sheet', async ({
  page,
}) => {
  const probe = await watch(page);
  await enterReading(page);

  const opener = page.locator('.page__control--primary');
  await expect(opener).toHaveText(SHARE);
  await expect(opener).toHaveAccessibleName(SHARE);
  await expect(opener.locator('.page__export-thumb')).toHaveAttribute(
    'src',
    /templates\/heritage-thumb\.jpg$/,
  );
  // The preview is the sheet's own committed PNG, not a second drawing.
  await expect
    .poll(() =>
      page
        .locator('.page__export-thumb')
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBe(180);

  // The invitation is a فال-page suggestion; nothing appears on the poem.
  await page.waitForTimeout(DELAY_MS * 2);
  await expect(page.locator('.invite')).toHaveCount(0);

  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(SHEET);
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'شعر و تعبیر' })).toBeChecked();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.invite')).toHaveCount(0);

  await expectQuiet(page, probe);
});

test('the invitation arrives on the فال page after the delay and opens the same sheet', async ({
  page,
}) => {
  const probe = await watch(page);
  await enterReading(page);
  await turnToFaal(page);

  // Not immediate: the reader gets the interpretation first.
  await expect(page.locator('.invite')).toHaveCount(0);
  const invite = await expectInvite(page);

  await expect(invite.locator('.invite__title')).toContainText(INVITE_TITLE);
  await expect(invite.locator('.invite__title')).toContainText('✨');
  await expect(invite.locator('.invite__text')).toHaveText(INVITE_TEXT);
  await expect(invite.locator('.invite__optout input')).not.toBeChecked();
  await expect(invite.locator('img')).toHaveAttribute('src', /templates\/heritage-thumb\.jpg$/);

  // A generous target on the one action, and a card that stays inside the field
  // rather than lying over the colophon. The card is in the field's flow after
  // the oracle, so the measurement is taken at the end of that scroll.
  await page.locator('.page__field').evaluate((field) => {
    field.scrollTop = field.scrollHeight;
  });
  const geometry = await page.evaluate(() => {
    const card = document.querySelector('.invite') as HTMLElement;
    const cta = document.querySelector('.invite__cta') as HTMLElement;
    const field = document.querySelector('.page__field') as HTMLElement;
    const foot = document.querySelector('.page__foot') as HTMLElement;
    return {
      cta: cta.getBoundingClientRect().height,
      card: card.getBoundingClientRect().toJSON(),
      field: field.getBoundingClientRect().toJSON(),
      foot: foot.getBoundingClientRect().toJSON(),
    };
  });
  expect(geometry.cta).toBeGreaterThanOrEqual(44);
  expect(geometry.card.bottom).toBeLessThanOrEqual(geometry.field.bottom + 1);
  expect(geometry.card.bottom).toBeLessThanOrEqual(geometry.foot.top);

  // The suggestion never opens the sheet on its own.
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.locator('.invite__cta').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(SHEET);
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'فقط شعر' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'فقط تعبیر' })).not.toBeChecked();

  // Closing returns focus to the foot's export control — the invitation is gone,
  // so it cannot be the opener the sheet hands focus back to.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.invite')).toHaveCount(0);
  await expect(page.locator('.page__control--primary')).toBeFocused();

  // The session has shared; the card does not come back.
  await page.waitForTimeout(DELAY_MS * 2);
  await expect(page.locator('.invite')).toHaveCount(0);

  await expectQuiet(page, probe);
});

test('dismissing is session-only and does not write a preference', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page);
  await turnToFaal(page);
  await expectInvite(page);

  await page.getByRole('button', { name: DISMISS }).click();
  await expect(page.locator('.invite')).toHaveCount(0);
  await expect(page.locator('.page__head')).toBeFocused();
  expect(await page.evaluate(() => localStorage.length), 'no preference written').toBe(0);

  // The same session keeps it away, even after the page is turned and back.
  await page.getByRole('button', { name: BACK }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  await page.waitForTimeout(DELAY_MS * 2);
  await expect(page.locator('.invite')).toHaveCount(0);
  await turnToFaal(page);
  await page.waitForTimeout(DELAY_MS * 2);
  await expect(page.locator('.invite')).toHaveCount(0);

  // A fresh draw is still the same reading session. «فال دوباره» asks for a new
  // interpretation, not a new invitation.
  await page.getByRole('button', { name: REDRAW }).click();
  await expect
    .poll(() => page.locator('.page__number').textContent())
    .not.toBe(`غزل شمارهٔ ${String(RECORD.ghazal.number)}`);
  await page.waitForTimeout(DELAY_MS * 2);
  await expect(page.locator('.invite')).toHaveCount(0);

  await expectQuiet(page, probe);
});

test('«دوباره نشان نده» is persisted on dismissal and survives a reload', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page);
  await turnToFaal(page);
  const invite = await expectInvite(page);

  await invite.locator('.invite__optout input').check();
  await expect(invite.locator('.invite__optout input')).toBeChecked();
  // Checking alone is not a preference: the card is still the reader's to close.
  expect(await page.evaluate(() => localStorage.length), 'nothing written on check').toBe(0);

  await page.getByRole('button', { name: DISMISS }).click();
  await expect(page.locator('.invite')).toHaveCount(0);
  expect(
    await page.evaluate((key) => ({ value: localStorage.getItem(key), length: localStorage.length }), STORAGE_KEY),
  ).toEqual({ value: '1', length: 1 });

  // The preference is the app's to keep across a reload and a new draw.
  await page.reload();
  await page.addInitScript(
    ({ index, count, delay }) => {
      Math.random = () => (index + 0.5) / count;
      (window as Window & { __faalInviteDelayMs?: number }).__faalInviteDelayMs = delay;
    },
    { index: PINNED_INDEX, count: snapshot.records.length, delay: DELAY_MS },
  );
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 15_000,
  });
  await turnToFaal(page);
  await page.waitForTimeout(DELAY_MS * 3);
  await expect(page.locator('.invite')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length), 'one preference, nothing else').toBe(1);

  await expectQuiet(page, probe);
});

test('opening the sheet directly suppresses the invitation without opting out', async ({
  page,
}) => {
  const probe = await watch(page);
  await enterReading(page);
  await turnToFaal(page);

  // The foot's control, not the card (which has not arrived yet).
  await page.locator('.page__control--primary').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.waitForTimeout(DELAY_MS * 3);
  await expect(page.locator('.invite')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length), 'a share is not an opt-out').toBe(0);

  // Next session, the suggestion is back: the note was for this reading.
  await page.getByRole('button', { name: 'بستن کتاب' }).click();
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 15_000,
  });
  await turnToFaal(page);
  await expectInvite(page);

  await expectQuiet(page, probe);
});

test('a share before the interpretation suppresses the invitation there too', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page);

  // An early share is still this reading session's share: the sheet was seen,
  // so the suggestion has nothing to offer when the reader turns the page.
  await page.locator('.page__control--primary').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await turnToFaal(page);
  await page.waitForTimeout(DELAY_MS * 3);
  await expect(page.locator('.invite')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length), 'a share is not an opt-out').toBe(0);

  await expectQuiet(page, probe);
});

test('leaving the فال page before the delay cancels the trigger', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page, { width: 390, height: 844 }, 1_200);
  await turnToFaal(page);

  await page.waitForTimeout(500);
  await page.getByRole('button', { name: BACK }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  await page.waitForTimeout(1_600);
  await expect(page.locator('.invite')).toHaveCount(0);

  // Back on the interpretation, the clock starts over rather than firing stale.
  await turnToFaal(page);
  await expectInvite(page);

  await expectQuiet(page, probe);
});

test('the invitation is compact and still reachable at 320 px', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page, { width: 320, height: 740 });
  await turnToFaal(page);
  const invite = await expectInvite(page);

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    'no horizontal scroll',
  ).toBe(0);

  // The field is the one scroll region; the card is in its flow, never over the
  // poem. A narrow screen may need one drag to bring the action into reach.
  await page.locator('.page__field').evaluate((field) => {
    field.scrollTop = field.scrollHeight;
  });
  await expect(invite.locator('.invite__cta')).toBeInViewport();
  await invite.locator('.invite__cta').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await expectQuiet(page, probe);
});

test('the card enters with a short fade and stays still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterReading(page);
  await turnToFaal(page);
  await expectInvite(page);
  expect(
    await page.locator('.invite').evaluate((element) => getComputedStyle(element).animationName),
    'reduced motion has no entrance animation',
  ).toBe('none');
});
