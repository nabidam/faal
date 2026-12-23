// The share sheet e2e — U7's module obligation: R15 and R16, plus Screen D's
// states (PLAN § 4).
//
// What this file owns, and why it is not more of `share.spec.ts`: U6 proved the
// card is a real 1080×1920 PNG through the documented seam. This asks the
// question a reader asks — can I open the chooser, pick a template, see the
// card I am about to save, save it, and get out again with my keyboard and my
// focus intact?
//
// So every journey here starts at «ساخت تصویر» and stays on the sheet:
//
// - **R16** — the sheet is a `<dialog>` that is `:modal`, labelled by its own
//   heading, with a background that cannot take focus; Tab cannot leave it and
//   Escape closes it.
// - **R15** — the opener is reachable by Tab alone, Enter opens the sheet, the
//   first template radio holds focus, the arrows change the template (native
//   radio behaviour), and closing returns focus to «ساخت تصویر».
// - **Screen D** — `fonts` holds the preview and the save until
//   `document.fonts.ready` resolves; `rendering` never disables the radios;
//   `done` is one polite line and no focus movement; `failed` keeps the card
//   and offers one sentence plus «تلاش دوباره».
//
// The draw is pinned through the adapter's only input, `Math.random`, so the
// number on the page — and therefore the file name — is deterministic. The
// record pinned is the corpus's longest matla, the worst case the card layout
// has to hold, which is also what `share.spec.ts` renders.
//
// The failure is staged through the *documented* seam: the sheet saves through
// `window.__faalShare.download` (client/src/share/seam.ts), so replacing that
// one method is the compositor refusing to save, not a mock of the sheet.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';
import sharp from 'sharp';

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
const SHARE = 'ساخت تصویر فال';
const CLOSE = 'بستن';
const SAVE = 'ذخیرهٔ تصویر';
const RETRY = 'تلاش دوباره';
const SAVED_TEXT = 'تصویر ذخیره شد';
const OPENED_TEXT = 'تصویر در برگهٔ تازه باز شد. برای ذخیره، آن را نگه دارید.';
const FAILED_TEXT = 'تصویر ذخیره نشد. دوباره بکوشید.';
const FILE_NAME = `fal-hafez-${RECORD.ghazal.number}.png`;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CARD_RATIO = 9 / 16;

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const faDigits = (value: number | string) =>
  String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);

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
    // «رد کردن» unmounts the clip that is still buffering, so the browser
    // reports that one `.mp4` as aborted. That is the doorway working (U4),
    // not a broken request; everything else has to be quiet.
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

/** Enter the page through the skip path with the draw pinned to `RECORD`. */
async function enterReading(page: Page, viewport = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  await page.addInitScript(
    ({ index, count }) => {
      Math.random = () => (index + 0.5) / count;
    },
    { index: PINNED_INDEX, count: snapshot.records.length },
  );

  await page.goto('/');
  await page.getByRole('button', { name: OPEN }).click();
  await page.getByRole('button', { name: SKIP }).click();
  await expect(page.getByRole('region', { name: 'غزل' })).toBeVisible();
  await expect(page.locator('.page__number')).toContainText(faDigits(RECORD.ghazal.number));
  // The foot (and the share opener) is `inert` — out of the tab order and not
  // pressable — until the reveal settles (R15); the sheet's own journey starts
  // once it has.
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 15_000,
  });
  // Every journey in this file starts at «ساخت تصویر», and that control lives on
  // the فال page: the ghazal page's foot carries only «تعبیر فال» (DESIGN § Foot).
  await page.getByRole('button', { name: 'تعبیر غزل' }).click();
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
}

/** Wait for the live card, and for its bytes to have been decoded. */
async function waitForCard(page: Page) {
  const card = page.locator('.sheet__card');
  await expect(card).toBeVisible();
  await card.evaluate((image) => (image as HTMLImageElement).decode());
  return card;
}

/** A stable digest of the preview's `src`, i.e. of the rendered PNG bytes. */
async function previewDigest(page: Page) {
  return page.evaluate(() => {
    const image = document.querySelector('.sheet__card') as HTMLImageElement | null;
    if (!image) return null;
    const src = image.getAttribute('src') ?? '';
    let hash = 0;
    for (let index = 0; index < src.length; index += 1) {
      hash = (hash * 31 + src.charCodeAt(index)) | 0;
    }
    return { prefix: src.slice(0, 22), length: src.length, hash };
  });
}

test('R16/R15: the sheet is a labelled modal dialog, traps focus, and Escape returns it', async ({
  page,
}) => {
  const probe = await watch(page);
  await enterReading(page);

  await page.getByRole('button', { name: SHARE }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // R16 — a native modal, labelled by its heading.
  expect(await dialog.evaluate((element) => (element as HTMLDialogElement).matches(':modal'))).toBe(
    true,
  );
  await expect(dialog).toHaveAccessibleName('اشتراک‌گذاری');
  const labelId = await dialog.getAttribute('aria-labelledby');
  expect(labelId).toBeTruthy();
  await expect(page.locator(`#${labelId}`)).toHaveText('اشتراک‌گذاری');

  // A phone gets the bottom sheet: flush to the bottom edge, full width.
  const box = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  });
  expect(Math.abs(box.bottom - box.viewport.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.right - box.viewport.width)).toBeLessThanOrEqual(1);

  await waitForCard(page);

  // Focus lands on the chosen template's radio, which is the first of the group.
  expect(
    await page.evaluate(() => {
      const active = document.activeElement as HTMLInputElement | null;
      return {
        type: active?.type,
        name: active?.getAttribute('name'),
        checked: active?.checked,
        first: document.querySelector('input[name="template"]') === active,
      };
    }),
  ).toEqual({ type: 'radio', name: 'template', checked: true, first: true });

  // R16 — the background is inert: nothing outside the dialog takes focus.
  const escaped = await page.evaluate(() => {
    return ['.page__field', '.page__control', '.page__control--primary'].map((selector) => {
      const element = document.querySelector(selector) as HTMLElement;
      element.focus();
      return document.activeElement === element;
    });
  });
  expect(escaped, 'no background control takes focus').toEqual([false, false, false]);

  // Tab cycles inside the sheet — through radios, save and close — and never
  // reaches the page behind it. Every control it reaches carries the studio
  // focus ring (`--gold` = #e3c078 on `--ink-800`).
  const RING = 'rgb(227, 192, 120)';
  const visited = new Set<string>();
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const dialogElement = document.querySelector('dialog') as HTMLDialogElement;
      const active = document.activeElement as HTMLElement | null;
      const ring = active ? getComputedStyle(active) : null;
      const key =
        active instanceof HTMLInputElement
          ? `radio:${active.name}:${active.value}`
          : (active?.getAttribute('aria-label') ?? active?.className ?? '');
      return {
        contained: !!active && dialogElement.contains(active),
        key,
        outline: {
          width: ring?.outlineWidth,
          style: ring?.outlineStyle,
          color: ring?.outlineColor,
        },
      };
    });
    expect(where.contained, 'Tab stays inside the sheet').toBe(true);
    expect(where.outline, `the ring on ${where.key}`).toEqual({
      width: '2px',
      style: 'solid',
      color: RING,
    });
    visited.add(where.key);
  }
  expect([...visited].sort()).toEqual(
    expect.arrayContaining(['radio:template:heritage', 'sheet__save', CLOSE]),
  );

  // R15 — Escape is one path out, and focus goes back to the opener.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(
    await page.evaluate(() => ({
      className: document.activeElement?.className,
      text: document.activeElement?.textContent?.trim(),
    })),
  ).toEqual({ className: 'page__control page__control--primary', text: SHARE });

  // R19 — opening and closing the sheet does not replay the reveal: it settles
  // on its own once, and nothing inside the page is left animating.
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 6_000,
  });
  expect(
    await page.evaluate(() =>
      (document.querySelector('.reading') as HTMLElement)
        .getAnimations({ subtree: true })
        .filter((animation) => animation.playState === 'running').length,
    ),
  ).toBe(0);

  await expectQuiet(page, probe);
});

test('R15: keyboard alone opens the sheet, and arrows re-render the preview', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page);

  // Tab to «ساخت تصویر» from the top of the page and open it with Enter.
  let presses = 0;
  while (presses < 8) {
    await page.keyboard.press('Tab');
    presses += 1;
    if (
      await page.evaluate(
        () => document.activeElement?.textContent?.trim() === 'ساخت تصویر فال',
      )
    ) {
      break;
    }
  }
  expect(presses, 'the opener is on the Tab path').toBeLessThanOrEqual(6);
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await waitForCard(page);

  const firstCard = await previewDigest(page);
  expect(firstCard?.prefix, 'the preview is the compositor’s PNG').toBe('data:image/png;base64,');
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();

  // Native radio behaviour: an arrow moves the selection within the group.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: 'نیمه‌شب' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'میراث' })).not.toBeChecked();
  expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).value)).toBe(
    'midnight',
  );

  await expect.poll(async () => (await previewDigest(page))?.hash).not.toBe(firstCard?.hash);
  const secondCard = await previewDigest(page);
  expect(secondCard?.hash).not.toBe(firstCard?.hash);
  expect(secondCard?.length).toBeGreaterThan(60_000);
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'ready');

  // Content mode switching updates the live preview immediately.
  await page.getByRole('radio', { name: 'فقط تعبیر' }).check();
  await expect.poll(async () => (await previewDigest(page))?.hash).not.toBe(secondCard?.hash);
  const faalOnly = await previewDigest(page);
  await page.getByRole('radio', { name: 'فقط شعر' }).check();
  await expect.poll(async () => (await previewDigest(page))?.hash).not.toBe(faalOnly?.hash);

  // …and back to template switching.
  await page.getByRole('radio', { name: 'میراث' }).check();
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();
  await expect(dialog).toBeVisible();

  await expectQuiet(page, probe);
});

test('fonts loading holds the preview and the save until the renderer can draw', async ({
  page,
}) => {
  const probe = await watch(page);

  // The sheet's only font gate is the browser's own `document.fonts.ready`. The
  // platform's promise resolves before the sheet paints in a warmed cache, so
  // the test holds it open to see the `fonts` state at all. The held promise is
  // installed *after* the page has entered and revealed (the page's own gate
  // needs the real promise), and before the sheet opens: the platform's promise,
  // delayed, exactly where Screen D waits on it. No product seam is added.
  await enterReading(page);
  await page.evaluate(() => {
    const gate = { release: () => {} };
    const pending = new Promise<void>((resolve) => {
      gate.release = () => resolve();
    });
    Object.defineProperty(document.fonts, 'ready', {
      configurable: true,
      get: () => pending,
    });
    (window as unknown as { __fontsGate: { release: () => void } }).__fontsGate = gate;
  });
  await page.getByRole('button', { name: SHARE }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-state', 'fonts');
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'fonts');
  await expect(page.locator('.sheet__card')).toHaveCount(0);

  await page.evaluate(() =>
    (window as unknown as { __fontsGate: { release: () => void } }).__fontsGate.release(),
  );

  // `rendering` may pass through; the end state is a drawn card and a live
  // save control.
  await expect(dialog).toHaveAttribute('data-state', 'ready');
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  const card = await waitForCard(page);
  expect(await card.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'ready');

  await expectQuiet(page, probe);
});

test('«ذخیرهٔ تصویر» downloads the drawn card and confirms without moving focus', async ({
  page,
}) => {
  const probe = await watch(page);
  await enterReading(page);
  await page.getByRole('button', { name: SHARE }).click();
  await waitForCard(page);

  const save = page.getByRole('button', { name: SAVE });
  await save.focus();
  await expect(save).toBeFocused();

  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(download.suggestedFilename()).toBe(FILE_NAME);

  const png = readFileSync((await download.path())!);
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), 'PNG signature').toBe(true);
  const meta = await sharp(png).metadata();
  expect(meta.format).toBe('png');
  expect(meta.width).toBe(1080);
  expect(meta.height).toBe(1920);

  const note = page.getByRole('dialog').locator('.sheet__note');
  await expect(note).toHaveText(SAVED_TEXT);
  await expect(save).toBeFocused();
  await expect(page.getByRole('dialog')).toBeVisible();

  await expect(note).toBeEmpty({ timeout: 8_000 });
  await expect(page.getByRole('dialog')).toBeVisible();

  await expectQuiet(page, probe);
});

test('a failed save keeps the card and offers one sentence and a retry', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page);
  await page.getByRole('button', { name: SHARE }).click();
  await waitForCard(page);

  const before = await page.locator('.sheet__card').getAttribute('src');
  expect(before).toBeTruthy();

  let downloads = 0;
  page.on('download', () => {
    downloads += 1;
  });

  // The compositor refuses, through its documented seam.
  await page.evaluate(() => {
    const store = window as unknown as {
      __faalShare: { download: unknown };
      __realDownload?: unknown;
    };
    store.__realDownload = store.__faalShare.download;
    store.__faalShare.download = () => Promise.reject(new Error('staged save failure'));
  });

  await page.getByRole('button', { name: /ذخیرهٔ/ }).click();

  await expect(page.getByRole('alert')).toHaveText(FAILED_TEXT);
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
  expect(await page.locator('.sheet__card').getAttribute('src'), 'the preview is kept').toBe(before);
  expect(downloads, 'nothing was downloaded').toBe(0);
  await expect(page.getByRole('button', { name: /ذخیرهٔ/ })).toBeEnabled();

  await page.evaluate(() => {
    const store = window as unknown as {
      __faalShare: { download: unknown };
      __realDownload?: unknown;
    };
    store.__faalShare.download = store.__realDownload;
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: RETRY }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^fal-hafez-${RECORD.ghazal.number}(-\\d+)?\\.png$`));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('dialog').locator('.sheet__note')).toHaveText(SAVED_TEXT);

  await expectQuiet(page, probe);
});

test('1440×900: the sheet is a centred panel that keeps the card at 9:16', async ({ page }) => {
  const probe = await watch(page);
  await enterReading(page, { width: 1440, height: 900 });

  await page.getByRole('button', { name: SHARE }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await waitForCard(page);

  const geometry = await page.evaluate(() => {
    const element = document.querySelector('dialog') as HTMLDialogElement;
    const preview = document.querySelector('.sheet__preview') as HTMLElement;
    const panel = element.getBoundingClientRect();
    const card = preview.getBoundingClientRect();
    return {
      width: panel.width,
      centre: (panel.left + panel.right) / 2,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      ratio: card.width / card.height,
      doc: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
    };
  });

  // Centred 720 px panel (DESIGN.md § Share sheet).
  expect(geometry.width).toBeLessThanOrEqual(720.5);
  expect(geometry.width).toBeGreaterThan(560);
  expect(Math.abs(geometry.centre - geometry.viewport.width / 2)).toBeLessThanOrEqual(2);
  // The live preview keeps the card's own ratio, ±0.5 %.
  expect(Math.abs(geometry.ratio - CARD_RATIO) / CARD_RATIO).toBeLessThan(0.005);
  expect(geometry.doc.scrollWidth).toBeLessThanOrEqual(geometry.doc.clientWidth + 1);

  // The close control ends the sheet and hands focus back to the opener.
  await dialog.getByRole('button', { name: CLOSE }).click();
  await expect(dialog).toBeHidden();
  expect(
    await page.evaluate(() => ({
      className: document.activeElement?.className,
      text: document.activeElement?.textContent?.trim(),
    })),
  ).toEqual({ className: 'page__control page__control--primary', text: SHARE });

  await expectQuiet(page, probe);
});

test('Screen D: no drawn card leaves «ذخیرهٔ تصویر» disabled', async ({ page }) => {
  // The template index itself is missing: there is no template, no selection
  // and no card, so the control that would take a card away is not offered.
  await page.route('**/templates/index.json', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"missing"}' }),
  );

  await enterReading(page);
  await page.getByRole('button', { name: SHARE }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('.sheet__card')).toHaveCount(0);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('Screen D: one rejected manifest is reported, and the rest still works', async ({ page }) => {
  await page.route('**/templates/midnight.json', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"missing"}' }),
  );

  await enterReading(page);
  await page.getByRole('button', { name: SHARE }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await expect(page.getByText('یک قالب خوانده نشد و در فهرست نیست.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'نیمه‌شب' })).toHaveCount(0);

  const card = await waitForCard(page);
  expect(await card.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'ready');
  await expect(page.getByRole('button', { name: /ذخیرهٔ/ })).toBeEnabled();
});

test('Screen D: «تلاش دوباره» loads again when every manifest was rejected', async ({ page }) => {
  const ids = ['heritage', 'midnight', 'modern', 'celestial', 'garden-a', 'garden-b'];
  const loads: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const id of ids) {
    await page.route(`**/templates/${id}.json`, (route) => {
      loads[id] += 1;
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"missing"}' });
    });
  }

  await enterReading(page);
  await page.getByRole('button', { name: SHARE }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-state', 'failed');
  await expect(page.getByRole('alert')).toBeVisible();
  // The reading page prefetches the default template's preview, so the first
  // open may follow one earlier read of that manifest; every manifest must
  // still have been asked for, and nothing may be skipped.
  for (const id of ids) {
    expect(loads[id], `the first open loaded ${id}`).toBeGreaterThanOrEqual(1);
  }
  const firstRound = { ...loads };

  await page.getByRole('button', { name: RETRY }).click();

  // «تلاش دوباره» is one more fetch of each manifest, never a cached list.
  await expect
    .poll(() => loads, { message: '«تلاش دوباره» re-fetches every manifest' })
    .toEqual(Object.fromEntries(ids.map((id) => [id, firstRound[id] + 1])));
  await expect(dialog).toHaveAttribute('data-state', 'failed');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: RETRY })).toBeVisible();
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'failed');
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
});

// iOS Safari drops `<a download>` on a `blob:` URL without an error; the click
// fires and nothing is saved. With no share sheet in this browser, «ذخیرهٔ
// تصویر» must open the PNG in its own tab and tell the person to long-press,
// never claim «تصویر ذخیره شد» for a save that did not happen.
test.describe('a platform that cannot download a blob', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });

  test('iOS: save opens the card in a tab and does not claim a save', async ({ page }) => {
    const probe = await watch(page);
    await enterReading(page);
    await page.getByRole('button', { name: SHARE }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await waitForCard(page);

    let downloads = 0;
    page.on('download', () => {
      downloads += 1;
    });

    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: SAVE }).click(),
    ]);

    await expect(dialog.locator('.sheet__note')).toHaveText(OPENED_TEXT);
    expect(downloads, 'no download is attempted on iOS').toBe(0);
    await expect.poll(() => popup.url()).toMatch(/^blob:/);
    await popup.close();

    await expectQuiet(page, probe);
  });
});
