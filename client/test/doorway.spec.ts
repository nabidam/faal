// U4 e2e — the doorway's states and the cinematic layer (PLAN § 4, Screen A and
// Screen B; R1, R2, R3, R4).
//
// The kernel journey in kernel.spec.ts is the visitor's promise; this file is
// the unit's own obligations, the ones that are cheap to break and expensive to
// notice: the target arms on press, the 400 ms loading state holds the shut
// book with the target disabled and nothing playing, each next clip is fetched
// while the previous one still runs (never at load), the hairline exists and
// follows real playback, a refused `play()` is the reading state rather than an
// error, the
// night ground is still before the tap, and reduced motion never asks for a
// clip. Everything runs at 390×844, the kernel journey's phone.

import { expect, test, type Page } from 'playwright/test';

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';

interface Wire {
  clips: string[];
  stills: string[];
  console: string[];
  violations: string[];
}

/** The network and the console, watched from before the document exists. */
async function watch(page: Page): Promise<Wire> {
  const wire: Wire = { clips: [], stills: [], console: [], violations: [] };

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
  page.on('request', (request) => {
    const url = request.url();
    if (url.endsWith('.mp4')) wire.clips.push(url);
    if (url.endsWith('page-still.jpg')) wire.stills.push(url);
  });

  return wire;
}

async function expectQuiet(page: Page, wire: Wire) {
  wire.violations = await page.evaluate(
    () => (window as unknown as { __violations?: string[] }).__violations ?? [],
  );
  expect(wire.violations, 'CSP violations (the hairline writes through CSSOM)').toEqual([]);
  expect(wire.console, 'console errors').toEqual([]);
}

const clipNamed = (wire: Wire, name: string) => wire.clips.filter((url) => url.endsWith(name));

test('the target arms on press, then 400 ms on the shut book', async ({ page }) => {
  const wire = await watch(page);

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');

  const opener = page.getByRole('button', { name: OPEN });
  await expect(opener).toHaveAttribute('data-armed', 'false');

  // Screen A `armed`: the press is answered before the click exists — the
  // border and label warm, and the target lifts by 1.012.
  const box = await opener.boundingBox();
  if (!box) throw new Error('the target has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(opener).toHaveAttribute('data-armed', 'true');
  // The lift is a 180 ms transition, so the matrix is read once it has run.
  await expect
    .poll(
      () =>
        opener.evaluate((element) => {
          const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
          return matrix.a;
        }),
      { timeout: 1_000 },
    )
    .toBeGreaterThan(1.005);
  const scale = await opener.evaluate((element) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return matrix.a;
  });
  expect(scale).toBeLessThan(1.02);

  await page.mouse.up();

  // Screen A `loading`: the book stays shut, the target is disabled, and
  // nothing is playing yet.
  await expect(page.locator('[data-phase="loading"]')).toBeVisible({ timeout: 500 });
  await expect(page.locator('.doorway__loading')).toHaveCount(0);
  await expect(opener).toBeDisabled();
  await expect(page.getByRole('button', { name: SKIP })).toBeVisible({ timeout: 200 });
  expect(
    await page.evaluate(() => [...document.querySelectorAll('video')].every((video) => video.paused)),
    'no clip is playing during the loading state',
  ).toBe(true);

  // …and it is gone in favour of clip one, not long after the 400 ms.
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'clip1', {
    timeout: 1_500,
  });

  await expectQuiet(page, wire);
});

test('clip two is fetched during clip one, never at load, and the hairline follows playback', async ({
  page,
}) => {
  const wire = await watch(page);

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  expect(wire.clips, 'no .mp4 before the tap (R2)').toEqual([]);

  await page.getByRole('button', { name: OPEN }).click();
  await expect(page.locator('[data-phase="loading"]')).toBeVisible({ timeout: 500 });

  // R2 still holds through the loading state: only clip one is asked for.
  expect(clipNamed(wire, 'second.mp4'), 'clip two waits for clip one').toEqual([]);
  expect(clipNamed(wire, 'first.mp4').length, 'clip one buffers at the tap').toBeGreaterThan(0);

  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'clip1', {
    timeout: 1_500,
  });

  // R3's preload half: clip two's `src` exists — and its bytes are on their way
  // — while clip one is still playing. A second <video> with no src at load is
  // exactly what this asserts against.
  await expect
    .poll(() => clipNamed(wire, 'second.mp4').length, { timeout: 4_000 })
    .toBeGreaterThan(0);
  const playing = await page.evaluate(() => {
    const videos = [...document.querySelectorAll('video')];
    return {
      phase: document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? '',
      count: videos.length,
      ended: videos[0]?.ended ?? true,
      muted: videos.every((video) => video.muted),
      controls: videos.some((video) => video.controls),
      pictureInPicture: videos.every((video) => video.disablePictureInPicture),
    };
  });
  expect(playing.phase, 'clip two is fetched during clip one').toBe('clip1');
  expect(playing.count).toBe(2);
  expect(playing.ended, 'clip one had not finished when clip two was fetched').toBe(false);
  expect(playing.muted, 'no audio').toBe(true);
  expect(playing.controls, 'no controls').toBe(false);
  expect(playing.pictureInPicture, 'no PiP').toBe(true);

  // R13: the only element that may carry a `style` attribute is the hairline's
  // fill, and it carries one because the island writes it through the CSSOM —
  // never markup. Nothing else in the cinematic is styled from script.
  const styled = await page.evaluate(() =>
    [...document.querySelectorAll('[style]')]
      .map((element) => element.className)
      .filter((name) => name !== 'cinematic__progress-fill'),
  );
  expect(styled).toEqual([]);

  // The 2 px gold hairline: present over the cinematic and moving with the
  // real playback clock, not with a timer of its own.
  const hairline = page.locator('.cinematic__progress');
  await expect(hairline).toBeVisible();
  expect(
    await hairline.evaluate((element) => getComputedStyle(element).height),
  ).toBe('2px');

  const played = await page.evaluate(async () => {
    const read = () => {
      const fill = document.querySelector('.cinematic__progress-fill');
      if (!fill) return 0;
      return new DOMMatrixReadOnly(getComputedStyle(fill).transform).a;
    };
    const first = read();
    await new Promise((resolve) => setTimeout(resolve, 900));
    return [first, read()];
  });
  expect(played[1], 'the hairline has length while the clip plays').toBeGreaterThan(0.02);
  expect(played[1], 'the hairline advances with playback').toBeGreaterThan(played[0]);

  // Screen B `skipped`: the layer leaves nothing behind.
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  expect(await page.locator('video').count(), 'the video is removed from the DOM').toBe(0);

  await expectQuiet(page, wire);
});

test('clip three is fetched during clip two and the chain ends on the page', async ({ page }) => {
  const wire = await watch(page);

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();

  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'clip1', {
    timeout: 1_500,
  });
  expect(clipNamed(wire, 'third.mp4'), 'clip three waits for clip two').toEqual([]);

  // Clip two starts when clip one ends; clip three must already be on its way.
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'clip2', {
    timeout: 6_000,
  });
  await expect
    .poll(() => clipNamed(wire, 'third.mp4').length, { timeout: 2_000 })
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? '',
    ),
    'clip three is fetched during clip two',
  ).toBe('clip2');

  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'clip3', {
    timeout: 6_000,
  });
  // The ritual ends on its own, with no skip: ten seconds of encoded clips
  // (4 s, 4 s, 2 s) plus the 400 ms loading state.
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible({ timeout: 12_000 });
  expect(await page.locator('video').count(), 'every clip left the DOM').toBe(0);

  await expectQuiet(page, wire);
});

test('a refused play() is the reading state, not an error', async ({ page }) => {
  const wire = await watch(page);

  // The autoplay refusal of Screen B: `play()` rejects the way Chrome rejects
  // it when a policy forbids the clip.
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function play(): Promise<void> {
      return Promise.reject(new DOMException('blocked by policy', 'NotAllowedError'));
    };
  });

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();

  // The refusal lands on the page directly — clip one's state is never shown
  // with a picture that cannot start.
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible({ timeout: 5_000 });
  expect(await page.locator('video').count()).toBe(0);
  await expect(page.locator('.doorway__error')).toHaveCount(0);

  await expectQuiet(page, wire);
});

test('reduced motion is poster only: no clip, straight to the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const wire = await watch(page);

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: OPEN }).click();

  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  expect(wire.clips, 'reduced motion requests no .mp4 (R4)').toEqual([]);
  expect(await page.locator('video').count()).toBe(0);
  await expect(page.locator('.doorway__loading')).toHaveCount(0);
  await expect(page.locator('[data-reveal="settled"]')).toHaveCount(1);

  await expectQuiet(page, wire);
});

test('the night ground is still: the poster is the only image and nothing runs', async ({ page }) => {
  const wire = await watch(page);

  await page.addInitScript(() => {
    const store = window as unknown as { __longtasks: number[] };
    store.__longtasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) store.__longtasks.push(entry.duration);
    }).observe({ entryTypes: ['longtask'] });
  });

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  // R1's floor: the first paint is the poster and nothing else, and there is no
  // .mp4 or page still to pay for (R2, R18).
  const images = await page.evaluate(() =>
    [...document.images].map((image) => new URL(image.currentSrc || image.src).pathname),
  );
  expect(images).toEqual(['/app/assets/media/book-poster.jpg']);
  expect(wire.clips).toEqual([]);
  expect(wire.stills).toEqual([]);

  // R13: no markup-level `style` attribute on the first paint (the island's
  // only CSSOM write is the hairline, and it does not exist yet).
  expect(await page.locator('[style]').count(), 'no style attribute in the markup').toBe(0);

  // Only the secondary instruction carries a subtle opacity breath on the
  // night ground; no other element animates while the reader makes a نیّت.
  const runningAnimations = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) => (animation as CSSAnimation).animationName),
  );
  expect(runningAnimations, 'only the subtle instruction opacity breath runs').toEqual([
    'doorway-hint',
  ]);

  // The idle ground before the tap is one cheap frame: no long task over 200 ms.
  const longtasks = await page.evaluate(
    () => (window as unknown as { __longtasks?: number[] }).__longtasks ?? [],
  );
  expect(longtasks.filter((duration) => duration > 200), 'long tasks before the tap').toEqual([]);

  await expectQuiet(page, wire);
});

test('R4/R12: a slow draw under reduced motion is a busy shut book, not a dead opener', async ({
  page,
}) => {
  // The reviewer's repro: with `prefers-reduced-motion: reduce` the loading
  // state is skipped (no cinematic, R4), so a slow draw used to leave
  // `phase="idle"`, `aria-busy="false"`, no status line, and an enabled opener
  // that `begin` refuses to honour. The busy state now lives on the shut book.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const wire = await watch(page);

  // The seam settles after 1.5 s with `undefined` (the real fixtures draw):
  // long enough to observe the busy state, short enough to see the page arrive.
  await page.addInitScript(() => {
    (window as unknown as { __faalDraw: () => unknown }).__faalDraw = () =>
      new Promise((resolve) => setTimeout(() => resolve(undefined), 1_500));
  });

  await page.goto('/app/');
  await page.waitForLoadState('networkidle');
  const opener = page.getByRole('button', { name: OPEN });
  await opener.click();

  // At 300 ms the draw is still pending: the book is busy, the target is
  // disabled rather than enabled-but-inert, and no clip is involved.
  await page.waitForTimeout(300);
  await expect(page.locator('.doorway')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.doorway__loading')).toHaveCount(0);
  await expect(opener).toBeDisabled();
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'idle');
  expect(await page.locator('video').count(), 'reduced motion stays poster-only').toBe(0);
  expect(wire.clips, 'no .mp4 on the reduced-motion busy path').toEqual([]);

  // …and the page arrives once the draw lands, with no clip ever requested.
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('[data-reveal="settled"]')).toHaveCount(1);
  expect(wire.clips).toEqual([]);
  expect(await page.locator('video').count()).toBe(0);

  await expectQuiet(page, wire);
});
