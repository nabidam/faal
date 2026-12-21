// R15, driven the way a reader with no mouse has to drive it — U9's keyboard
// obligation (PLAN § 3 R15, § 6 U9; client/DESIGN.md § Accessibility
// decisions).
//
// One journey, no pointer: Tab / Shift+Tab / Enter / Space / Escape only, from
// the closed book to a saved card and back out. Everything a keyboard reader
// needs is asserted as a fact about the document, not as a hope:
//
// - the book is the first stop, and the cinematic's «رد کردن» is the first
//   stop inside the layer that covers it;
// - the field is focusable, named, and scrolls under the arrow and page keys;
// - Tab leaves the field for the foot's own controls and never comes back to
//   it unless the reader asks;
// - the sheet opens with Enter, its radios answer the arrow keys, «ذخیرهٔ
//   تصویر» is on the Tab path, and Escape closes it with focus back on
//   «ساخت تصویر»;
// - **every** stop carries a painted ring: the computed `outline` (or a
//   box-shadow) has real width and a colour, checked on the element itself
//   rather than inferred from a `:focus-visible` selector.
//
// The journey runs at 390×844, the kernel journey's phone.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from 'playwright/test';

const OPEN = 'گشودن دیوان';
const SKIP = 'رد کردن';
const REDRAW = 'فال دوباره';
const SHARE = 'ساخت تصویر فال';
const SAVE = 'ذخیرهٔ تصویر';

/** The 25-couplet layout record, so the field has something to scroll: every
 *  corpus ghazal now fits one page (R8, page.spec), and R15 still has to prove
 *  that an overflowing field answers the arrow and page keys. */
const STRESS = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/stress.json', import.meta.url)), 'utf8'),
);

/** `--gold` on the night ground and `--gold-paper` on paper (DESIGN.md § Tokens). */
const GOLD = 'rgb(227, 192, 120)';
const GOLD_PAPER = 'rgb(104, 72, 15)';

interface Ring {
  /** Stable-enough identity for a stop: its class list plus its text. */
  where: string;
  outlineWidth: string;
  outlineStyle: string;
  outlineColor: string;
  boxShadow: string;
}

/** What the focused element paints, read from the computed style. */
async function ring(page: Page): Promise<Ring> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) throw new Error('nothing holds focus');
    const style = getComputedStyle(active);
    return {
      where: `${active.tagName.toLowerCase()}.${String(active.className || '').trim() || '(none)'}`,
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    };
  });
}

/** A stop is visible only if it actually paints something: ring or shadow. */
function expectPainted(entry: Ring, color: string) {
  const width = Number.parseFloat(entry.outlineWidth);
  const paintsOutline = entry.outlineStyle !== 'none' && Number.isFinite(width) && width > 0;
  const paintsShadow = entry.boxShadow !== 'none' && entry.boxShadow.trim() !== '';
  expect(
    paintsOutline || paintsShadow,
    `${entry.where} paints a focus ring (outline ${entry.outlineWidth} ${entry.outlineStyle}, shadow ${entry.boxShadow})`,
  ).toBe(true);
  if (paintsOutline) expect(entry.outlineColor, `the ring on ${entry.where}`).toBe(color);
}

/** The one element holding focus, as a class list, for readable assertions. */
async function focused(page: Page): Promise<string> {
  return page.evaluate(() => String((document.activeElement as HTMLElement | null)?.className ?? ''));
}

test('R15: the whole product is usable with Tab, Enter, Space and Escape alone', async ({ page }) => {
  await page.addInitScript((payload) => {
    (window as unknown as { __faalDraw: () => unknown }).__faalDraw = () => ({ ok: payload });
  }, STRESS);
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  // 1. The closed book is the first stop on the page, and it is the only one.
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the book is the first stop').toBe('doorway__open');
  expectPainted(await ring(page), GOLD);

  // 2. Enter opens the ritual. «رد کردن» is the first stop inside the layer
  //    that covers the book — reachable from frame one, not after clip one.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: SKIP })).toBeVisible({ timeout: 5_000 });
  await page.keyboard.press('Tab');
  expect(await focused(page), '«رد کردن» is the cinematic’s first stop').toBe('cinematic__skip');
  expectPainted(await ring(page), GOLD);

  // 3. Enter leaves the cinematic and lands on the page; the field is the first
  //    stop there and it is named.
  await page.keyboard.press('Enter');
  const field = page.getByRole('region', { name: 'غزل' });
  await expect(field).toBeVisible();
  // The stress record has done its job (the field overflows for step 4); from
  // here the pages are real draws, so «فال دوباره» really changes the record.
  await page.evaluate(() => {
    delete (window as unknown as { __faalDraw?: unknown }).__faalDraw;
  });
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the field is the page’s first stop').toBe('page__field');
  await expect(field).toHaveAccessibleName(/^غزل شمارهٔ /);
  expectPainted(await ring(page), GOLD_PAPER);

  // 4. The field scrolls under the keyboard: arrows by a line, PageDown by a
  //    window, and the overflow hint is spent by the reader's own move.
  await expect(field).toHaveJSProperty('scrollTop', 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => field.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press('PageDown');
  await expect
    .poll(() => field.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(10);
  await expect(page.locator('.page__hint')).toHaveCount(0);

  // 5. Tab leaves the field — the poem is not a keyboard prison — and walks the
  //    foot's own controls in reading order. The foot is only on the Tab path
  //    once the reveal has settled: it is `inert` while it is still fading, so
  //    the ring can never paint on an ancestor that is not painted (R15).
  await expect(page.locator('.reading')).toHaveAttribute('data-reveal', 'settled', {
    timeout: 10_000,
  });
  await page.keyboard.press('Tab');
  expect(await focused(page), 'Tab leaves the field for «تعبیر غزل»').toBe('page__control');
  await expect(page.getByRole('button', { name: 'تعبیر غزل' })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  // 5b. Tab moves to the icon-only play button, then to «ساخت تصویر», and
  //     Shift+Tab returns through them to «تعبیر غزل».
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the audio play button follows «تعبیر غزل»').toBe(
    'page__control page__control--audio',
  );
  await expect(page.getByRole('button', { name: /پخش صوت غزل/ })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);
  await page.keyboard.press('Tab');
  expect(await focused(page), '«ساخت تصویر فال» follows the audio play button').toBe(
    'page__control page__control--primary page__control--export',
  );
  await expect(page.getByRole('button', { name: SHARE })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: /پخش صوت غزل/ })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'تعبیر غزل' })).toBeFocused();

  // 5c. Enter turns the sheet. The فال page is where the reader's other
  //     actions live — «بستن کتاب», «بازگشت به غزل», «فال دوباره», «ساخت
  //     تصویر» — and focus goes to that side's heading. A record that fits is
  //     not a Tab stop (the field takes the keyboard only while it scrolls), so
  //     the next stop is the quiet «بستن کتاب» at the end of the oracle.
  await page.keyboard.press('Enter');
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(page.locator('.page__head')).toBeFocused();

  await page.keyboard.press('Tab');
  expect(await focused(page), '«بستن کتاب» follows the oracle').toBe('page__close');
  await expect(page.getByRole('button', { name: 'بستن کتاب' })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  await page.keyboard.press('Tab');
  expect(await focused(page), '«بازگشت به غزل» opens the فال page’s foot').toBe('page__control');
  await expect(page.getByRole('button', { name: 'بازگشت به غزل' })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  await page.keyboard.press('Tab');
  expect(await focused(page), '«فال دوباره» follows «بازگشت به غزل»').toBe(
    'page__control page__control--redraw',
  );
  await expect(page.getByRole('button', { name: REDRAW })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  await page.keyboard.press('Tab');
  expect(await focused(page), '«ساخت تصویر» follows «فال دوباره»').toBe(
    'page__control page__control--primary',
  );
  await expect(page.getByRole('button', { name: SHARE })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  // 6. Enter opens the sheet. Focus lands on the chosen template's radio.
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('.sheet__preview')).toHaveAttribute('data-preview', 'ready', {
    timeout: 20_000,
  });
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeFocused();
  expectPainted(await ring(page), GOLD);

  // 7. Native radio behaviour: the arrow keys move within the group.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: 'نیمه‌شب' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'نیمه‌شب' })).toBeFocused();
  expectPainted(await ring(page), GOLD);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'میراث' })).toBeChecked();

  // 8. Tab reaches «ذخیرهٔ تصویر» and the close control, still inside the sheet.
  await page.keyboard.press('Tab');
  const save = page.getByRole('button', { name: SAVE });
  await expect(save).toBeFocused();
  expectPainted(await ring(page), GOLD);
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the close control is on the Tab path').toBe('sheet__close');
  expectPainted(await ring(page), GOLD);

  // 9. Escape closes it, and focus goes back to the opener (R15/R16).
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: SHARE })).toBeFocused();
  expectPainted(await ring(page), GOLD_PAPER);

  // 10. Space is the other activation key: it draws again, the polite live
  //     region says so, and the side the reader was on stays put — the new
  //     interpretation replaces the old one. Focus moves to that side's heading
  //     (never a surprise scroll under the reader).
  await page.keyboard.press('Shift+Tab');
  expect(await focused(page), 'Shift+Tab walks back to «فال دوباره»').toBe(
    'page__control page__control--redraw',
  );
  expectPainted(await ring(page), GOLD_PAPER);

  const before = await page.locator('.page__number').textContent();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Space');
  await expect.poll(() => page.locator('.page__number').textContent()).not.toBe(before);
  await expect(page.locator('.page__live')).toContainText('فال تازه');
  await expect(page.locator('.reading')).toHaveAttribute('data-view', 'faal');
  await expect(page.locator('.page__head')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY), 'focus does not scroll the page').toBe(
    scrollBefore,
  );

  // …and the reader can get back to the field without the pointer. The folio
  // sits before the field in DOM order, so the heading hands Tab to the
  // «بستن کتاب» at the end of the oracle, then on to the foot.
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the heading hands Tab to «بستن کتاب»').toBe('page__close');
  await page.keyboard.press('Tab');
  expect(await focused(page), 'the field hands Tab to its control').toBe('page__control');
});
