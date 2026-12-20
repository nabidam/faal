// Audio playback e2e: icon-only foot Play trigger + docked bottom player bar.
//
// Asserts the UX & privacy contract:
// - By default the bottom player bar is hidden, zero audio bytes are fetched
//   (`preload="none"`), and the foot trigger is icon-only (no text label).
// - Pressing Play hides the trigger, opens the bottom player bar with Play/Pause,
//   Stop, and a seekable progress slider, and fetches the default voice MP3.
// - Turning to «تعبیر فال» keeps the player bar open and audio mounted.
// - Pressing Stop hides the bar, resets playback, restores the foot Play button,
//   and returns keyboard focus to it.
// - Redrawing resets playback and closes the bar without prefetching the next.
// - Missing audio fails calmly inside the bar with zero CSP violations.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';

const snapshot = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/fixtures/corpus.json', import.meta.url)), 'utf8'),
) as { records: { ghazal: { number: number } }[] };

async function enterGhazal(page: Page, index = 0) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(
    ({ idx, count }) => {
      Math.random = () => (idx + 0.5) / count;
    },
    { idx: index, count: snapshot.records.length },
  );
  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
}

test('icon play button opens bottom player bar, stop closes it and restores focus', async ({
  page,
}) => {
  const audioRequests: string[] = [];
  const violations: string[] = [];

  await page.addInitScript(() => {
    const store = window as unknown as { __violations: string[] };
    store.__violations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  page.on('request', (req) => {
    if (req.url().includes('/audio/')) audioRequests.push(new URL(req.url()).pathname);
  });

  await enterGhazal(page, 0);
  const firstNumber = snapshot.records[0].ghazal.number;
  const expectedPath = `/audio/soheil-ghassemi/ghazal-${String(firstNumber).padStart(3, '0')}.mp3`;

  // Default state: no fetch, bar hidden, icon-only button in foot.
  expect(audioRequests).toEqual([]);
  const audio = page.locator('audio');
  await expect(audio).toHaveAttribute('preload', 'none');
  await expect(audio).toHaveAttribute('src', expectedPath);
  await expect(page.locator('.player')).toHaveCount(0);

  const playTrigger = page.getByRole('button', { name: /پخش صوت غزل با صدای سهیل قاسمی/ });
  await expect(playTrigger).toBeVisible();
  expect((await playTrigger.textContent())?.trim()).toBe('');

  // Open player bar.
  await playTrigger.click();
  await expect.poll(() => audioRequests).toContain(expectedPath);
  await expect(playTrigger).toHaveCount(0);

  const bar = page.getByRole('region', { name: 'پخش‌کنندهٔ صوت' });
  await expect(bar).toBeVisible();
  await expect(page.locator('.reading')).toHaveAttribute('data-player', 'open');
  await expect(bar.getByRole('slider', { name: 'پیشرفت پخش' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'توقف' })).toBeVisible();

  // Pause & resume controls stay available.
  const pauseOrPlay = bar.getByRole('button', { name: /^(مکث|پخش)$/ });
  await expect(pauseOrPlay).toBeVisible();
  if ((await pauseOrPlay.getAttribute('aria-label')) === 'مکث') {
    await pauseOrPlay.click();
    await expect(bar.getByRole('button', { name: 'پخش' })).toBeVisible();
    await bar.getByRole('button', { name: 'پخش' }).click();
  }

  // Player stays open across «تعبیر فال».
  await page.getByRole('button', { name: 'تعبیر فال' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(bar).toBeVisible();

  // Back to ghazal, then Stop: bar hides, play trigger returns with focus.
  await page.getByRole('button', { name: 'بازگشت به غزل' }).click();
  await bar.getByRole('button', { name: 'توقف' }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.reading')).toHaveAttribute('data-player', 'closed');
  await expect(playTrigger).toBeVisible();
  await expect(playTrigger).toBeFocused();

  // Open again, then redraw: bar closes and next track is not prefetched.
  await playTrigger.click();
  await expect(bar).toBeVisible();
  const beforeCount = audioRequests.length;
  await page.getByRole('button', { name: 'تعبیر فال' }).click();
  await page.getByRole('button', { name: 'فال دوباره' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'ghazal');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('audio')).not.toHaveAttribute('src', expectedPath);
  expect(audioRequests.length).toBe(beforeCount);

  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { __violations?: string[] }).__violations ?? [],
    )),
  );
  expect(violations).toEqual([]);
});

test('missing ghazal audio shows a calm Persian error in the bar and stop closes it', async ({
  page,
}) => {
  await page.route('**/audio/**/*.mp3', (route) => route.fulfill({ status: 404, body: '' }));

  await enterGhazal(page, 0);
  const playTrigger = page.getByRole('button', { name: /پخش صوت غزل/ });
  await playTrigger.click();

  const bar = page.getByRole('region', { name: 'پخش‌کنندهٔ صوت' });
  await expect(bar).toBeVisible();
  await expect(bar.locator('.player__error')).toHaveText('صوت این غزل در دسترس نیست.');

  await bar.getByRole('button', { name: 'توقف' }).click();
  await expect(bar).toHaveCount(0);
  await expect(playTrigger).toBeVisible();
});
