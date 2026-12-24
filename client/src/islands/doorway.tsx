// The doorway island — KJ1 to KJ3, with U4's doorway motion and cinematic.
//
//   idle ──tap──▶ loading (400 ms) ──▶ clip ──end──▶ reading
//                    └────────── skip / refused / reduced motion ──▶ reading
//
// What this unit owes the kernel journey, and what the e2e asserts:
// nothing is fetched at load (R2) — the poster is a plain <img>, no <video>
// exists and no .mp4 is requested until the tap; the tap starts the one clip
// muted and inline, and its end enters the reading state; «رد کردن» is a real
// 44×44 button, first in DOM order, on screen from
// the first frame of the ritual. The still is requested at the tap, not at load
// (R18's fetch half). A refusal from `play()` and `prefers-reduced-motion:
// reduce` both go straight to the page, and the reduced-motion path never
// requests an .mp4 at all (R4).
//
// U4 adds the three things between the tap and the page (PLAN § 4, Screen A and
// Screen B):
//
// - **armed** — the target warms and lifts 1.012 while it is pressed, and it
//   stays armed through the loading state so the press has one visual answer.
// - **loading** — 400 ms on the shut book: the doorway's own poster stays, the
//   label «کتاب گشوده می‌شود…» appears, the target is disabled, nothing is
//   playing and «رد کردن» is already on screen (R3's 200 ms guarantee). Clip
//   one is buffering behind that state instead of after it.
// - **cinematic** — one clip: the cover opens, the camera dives toward
//   the page, and the zoom lands on the still. The master's three shots were
//   joined into one asset because three chained `<video>` elements cost three
//   requests, three decodes and three `ended`→`play()` handoffs before the page
//   could arrive; a 2 px gold hairline whose length follows actual playback; no
//   audio, no controls, no PiP; the element leaves the DOM on entry, so a skip
//   is clean. The dead holds at the end of the second and third shots are
//   trimmed in the derivative (CONVENTIONS.md § Media), and the encode plays
//   at 1.5×/1.5×/1.75× shot by shot, so the ritual is 6.3 s in one request.
//
// Nothing on the night ground animates on its own: no infinite keyframes, no
// gradient, no drifting glow. The only motion before the cinematic is the
// press's own 180 ms transform, and it is off under reduced motion.
//
// U5 adds the draw state machine (PLAN § 3, R5/R6/R7/R12/R22):
//
// - **one draw at a time** — every request owns an `AbortController`; a newer
//   request aborts the older one and unmount aborts whatever is still in flight.
//   An abort is not an error: the island drops it silently, because the reader
//   asked for the newer draw.
// - **in place** — «فال دوباره» sends the displayed `number` as `exclude` and
//   replaces the record; the ritual flag is a page-life ref (never storage), so
//   no clip is replayed, the reveal stays `settled`, the field resets to its top
//   and the URL never changes.
// - **calm failure** — `unavailable` and `rate_limited` retry once automatically
//   after `Retry-After` (default 1.5 s); `no_ghazal` is manual only. One draw
//   also carries the plan's 8 s deadline, around the attempt and its retry, so
//   an adapter that never settles (fixtures included) is the `unavailable`
//   surface rather than a ritual with no way out. Then one
//   Persian sentence for the code and «تلاش دوباره» — inline on the page, or on
//   the still-shut book. The surface exposes `data-retry` (automatic retries
//   performed) and `data-retry-wait` (the milliseconds honoured), which is how
//   the e2e sees the sleep without a clock in the component.
// - **the contract gate** — every record, from any adapter or from the test
//   seam, passes `assertDrawResponse` before it can reach the page.
//
// U7 adds the share surface: «ساخت تصویر فال» opens `islands/share-sheet.tsx`, a
// native modal `<dialog>` over the U6 composer, mounted beside the page so the
// poem's tree, its scroll offset and its reveal are untouched by it.
//
// The export discovery pass (owner, 2026-12-21) changes no share behaviour: the
// foot's primary control now carries the sheet's default template as a real
// thumbnail and says what it makes, and the فال page offers one quiet invitation
// after ten seconds of reading it. Both controls call the same `setSharing(true)`
// seam; the invitation never opens the sheet by itself, is retired for the rest
// of the reading session when dismissed or when the sheet was already opened,
// and its «دوباره نشان نده» is the one preference the app remembers (a single
// `localStorage` flag — never the نیّت, the draw, or anything about the reader).
// `window.__faalInviteDelayMs` (a positive number) is the documented e2e
// override for that ten-second wait, in the same spirit as
// `window.__faalDeadlineMs`; it is read at trigger time and never stored.
//
// Media derivatives are committed artifacts, never built at runtime; the exact
// encode commands are recorded in CONVENTIONS.md § Media.
//
// No inline styling anywhere: the production CSP is `style-src 'self'` and a
// markup `style` attribute is a violation, so every rule below lives in
// styles/app.css and every dynamic value is a data attribute.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import { corpus } from '../corpus/index';
import {
  CorpusError,
  type CorpusErrorCode,
  type Couplet,
  type DrawResponse,
} from '../corpus/types';
import { assertDrawResponse } from '../corpus/validate';
import {
  AudioElement,
  AudioPlayButton,
  AudioPlayerBar,
  useGhazalAudio,
} from './audio-player.tsx';
import ShareSheet from './share-sheet.tsx';
import { loadDefaultPreview, templateUrl } from '../share/templates';
// The clip is a build asset, not a `public/` file: Vite hashes it into
// `/_astro/`, which nginx serves `public, max-age=31536000, immutable`. A
// re-encode therefore gets a new name instead of hiding behind a stale cache —
// the reason the other media (poster, still) can only be cached for days.
import clipUrl from '../assets/media/doorway.mp4?url';

type Phase = 'idle' | 'loading' | 'clip' | 'reading';

/**
 * Screen A's `loading` state is 400 ms on the shut book (PLAN § 4). It is long
 * enough for clip one to buffer behind it and short enough that «رد کردن»,
 * which is already on screen, is the honest way out — and it is the number the
 * e2e holds the state to.
 */
const LOADING_MS = 400;

/**
 * Screen C's reveal states (PLAN § 4, DESIGN.md § Reveal): the page is painted
 * in `preparing` with the poetry invisible, one advance starts the CSS stagger
 * in `revealing`, and `settled` is the resting page. The value lives on the
 * reading surface as `data-reveal`, which is also what the e2e counts.
 */
type Reveal = 'preparing' | 'revealing' | 'settled';

/** The gate can be slow; this only stops a lost animation from pinning the
 *  surface in `revealing` for the rest of the page's life. It is far past the
 *  last step of the schedule (≈2.9 s at the 25-couplet cap). */
const SETTLE_GUARD_MS = 4_000;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface Media {
  poster: string;
  clip: string;
  still: string;
}

/** Persian digits are a rendering concern; the corpus stores Latin ones. */
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

/** The plan's default when the wire sent no usable `Retry-After` (1.5 s). */
const DEFAULT_RETRY_MS = 1_500;

/**
 * The poem's own type limits (DESIGN.md § Typography). `--verse-size` is set on
 * the field, never in an inline `style` attribute: CSSOM is what the production
 * CSP allows.
 *
 * `VERSE_FLOOR` is the hard readable floor; `VERSE_CEILING` is the app's reading
 * size, so a wide desktop field never sets the poem larger than the text around
 * it. Between them a page is set as large as it allows — one size for the whole
 * ghazal, since bayts of different sizes on one page would read as a mistake.
 */
const VERSE_FLOOR = 8;
const VERSE_CEILING = 16;

/**
 * Fit the ghazal to its page. There are two settings for a bayt — its two
 * hemistiches stacked on separate lines (the owner's default, 2026-12-19) or
 * paired on one line — and they are limited by different things: stacking
 * halves a line's width, pairing halves the block's height. `fitVerse()`
 * measures both at paint time and keeps whichever allows the larger type, so a
 * page never shrinks just to honour a setting it cannot afford. The width pass
 * uses a Range over each hemistich's text: a line's own box is the column, so
 * only the text's natural advance can bound the size.
 */
function fitVerse(field: HTMLElement): void {
  const couplets = Array.from(field.querySelectorAll<HTMLElement>('.couplet'));
  const page = field.querySelector<HTMLElement>('.page__couplets');
  if (couplets.length === 0 || !page) {
    // The فال page has no bayts; its prose has its own size.
    field.style.removeProperty('--verse-size');
    return;
  }

  // The stylesheet's clamp, read before the property is set: it is the
  // first-paint size, and the measurement reference for every cap below.
  field.style.removeProperty('--verse-size');
  const fallback =
    Number.parseFloat(getComputedStyle(couplets[0]).fontSize) || VERSE_FLOOR;

  // Each hemistich's natural advance, in em of the current size.
  const emWidths = couplets.map((couplet) => {
    const range = document.createRange();
    const widths = [...couplet.querySelectorAll<HTMLElement>('.couplet__line')].map((line) => {
      range.selectNodeContents(line);
      return range.getBoundingClientRect().width / fallback;
    });
    range.detach();
    return { widths, available: couplet.clientWidth };
  });

  const gapEm = () => {
    const css = getComputedStyle(couplets[0]).columnGap;
    return (Number.parseFloat(css) || 0) / fallback;
  };

  /** The largest size this setting allows, at the column's width and height. */
  const cap = (layout: 'stacked' | 'paired'): number => {
    page.setAttribute('data-layout', layout);
    // Force the setting's own layout before its height is read.
    void field.offsetHeight;
    const gap = gapEm();
    let size = VERSE_CEILING;
    for (const { widths, available } of emWidths) {
      const need =
        layout === 'paired'
          ? widths.reduce((sum, width) => sum + width, 0) + gap
          : Math.max(...widths);
      if (need <= 0 || available <= 0) continue;
      // 0.5 % of slack: sub-pixel side bearings differ from the printed advance.
      size = Math.min(size, available / (need * 1.005));
    }
    // The couplets block has no minimum height, unlike the scroll container:
    // its own height is the text's, so it is the honest em budget at `fallback`.
    // The flow, not the scroll container, owns the inset: subtracting it here
    // makes the height cap reachable in one pass instead of leaning on the
    // correction loop below.
    const flow = field.querySelector<HTMLElement>('.page__flow');
    const style = getComputedStyle(flow ?? field);
    const padding =
      Number.parseFloat(style.paddingBlockStart) + Number.parseFloat(style.paddingBlockEnd);
    const emHeight = page.getBoundingClientRect().height / fallback;
    if (emHeight > 0) size = Math.min(size, (field.clientHeight - padding) / emHeight);
    return size;
  };

  const stacked = cap('stacked');
  const paired = cap('paired');
  const layout = stacked >= paired ? 'stacked' : 'paired';
  page.setAttribute('data-layout', layout);
  let size = Math.max(VERSE_FLOOR, Math.min(VERSE_CEILING, Math.max(stacked, paired)));
  field.style.setProperty('--verse-size', `${size.toFixed(2)}px`);

  // Height is the second limit: leading and the 0.3 em gaps scale with the
  // type, so one proportional correction is enough — the loop is a guard, not
  // a search. It can never take the page under the readable floor.
  for (let pass = 0; pass < 4; pass += 1) {
    const over = field.scrollHeight - field.clientHeight;
    if (over <= 0) break;
    const next = Math.max(
      VERSE_FLOOR,
      size * (field.clientHeight / field.scrollHeight) * 0.995,
    );
    if (next >= size) break;
    size = next;
    field.style.setProperty('--verse-size', `${size.toFixed(2)}px`);
  }
}

/**
 * One sentence per canonical code (CONVENTIONS.md § Error style): cause and
 * recovery in the reader's own language. The adapter's `message` is diagnostic
 * and never rendered, and no code or English ever reaches the DOM.
 */
const FAILURE_TEXT: Record<CorpusErrorCode, string> = {
  no_ghazal: 'فال تازه‌ای نیامد. دوباره بکوشید.',
  rate_limited: 'درخواست‌ها پشت سر هم رسیدند. اندکی بعد دوباره بکوشید.',
  unavailable: 'فال نیامد. دوباره بکوشید.',
  contract: 'فال این بار درست نیامد. دوباره بکوشید.',
};

/** Never swallow a rejection: anything unrecognised is the unavailable path. */
function failureCode(reason: unknown): CorpusErrorCode {
  return reason instanceof CorpusError ? reason.code : 'unavailable';
}

/**
 * R12's deadline: a draw that never settles is not a page the reader can wait
 * out. Eight seconds is the plan's own number, it covers **every** adapter
 * (fixtures, HTTP, and the `__faalDraw` test seam), and its failure maps to
 * `unavailable` — the code whose surface is one sentence and «تلاش دوباره».
 *
 * `window.__faalDeadlineMs` is the documented e2e override (see the seam notes
 * in `src/corpus/fixtures.ts`): a test cannot sleep eight seconds, so it
 * shortens the same clock and asserts the same path.
 */
const DRAW_DEADLINE_MS = 8_000;

function drawDeadlineMs(): number {
  if (typeof window === 'undefined') return DRAW_DEADLINE_MS;
  const override = (window as Window & { __faalDeadlineMs?: unknown }).__faalDeadlineMs;
  return typeof override === 'number' && Number.isFinite(override) && override > 0
    ? override
    : DRAW_DEADLINE_MS;
}

/**
 * The interpretation invitation waits ten seconds: long enough that it never
 * arrives as the reader turns the sheet, late enough to be a suggestion after
 * the فال has been read rather than a popup in front of it.
 *
 * `window.__faalInviteDelayMs` shortens the same clock in the e2e (a test cannot
 * sit through ten seconds); the default is what a reader gets.
 */
const INVITE_DELAY_MS = 10_000;

function inviteDelayMs(): number {
  if (typeof window === 'undefined') return INVITE_DELAY_MS;
  const override = (window as Window & { __faalInviteDelayMs?: unknown }).__faalInviteDelayMs;
  return typeof override === 'number' && Number.isFinite(override) && override > 0
    ? override
    : INVITE_DELAY_MS;
}

/**
 * The invitation's only remembered fact. It is deliberately not a record of a
 * draw or a نیّت — one boolean, written only when the reader checks «دوباره نشان
 * نده» and then closes the card, so the app still has nothing about a reader to
 * lose. A blocked storage surface (private mode, a denied origin) simply leaves
 * the preference for this page life: `read` falls back to `false`, `write` is a
 * no-op, and the invitation still dismisses correctly.
 */
const INVITE_OPT_OUT_KEY = 'faal.invitation.opt-out';

function readInviteOptOut(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(INVITE_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeInviteOptOut(): void {
  try {
    window.localStorage.setItem(INVITE_OPT_OUT_KEY, '1');
  } catch {
    // The preference is still honoured for the rest of this page life.
  }
}

/**
 * One budget for one draw, including its automatic retry. The timer is cleared
 * the moment the work settles or the reader aborts, so a superseded draw never
 * fires a stale deadline into the page (R5).
 */
function withDeadline<T>(work: Promise<T>, signal: AbortSignal, ms: number): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new CorpusError('no_ghazal', 'the draw was aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      settle();
    };
    const timer = window.setTimeout(() => {
      finish(() => reject(new CorpusError('unavailable', 'the draw did not settle in time')));
    }, ms);
    const cancel = () => finish(() => reject(new CorpusError('no_ghazal', 'the draw was aborted')));
    signal.addEventListener('abort', cancel, { once: true });
    work.then(
      (value) => finish(() => resolve(value)),
      (reason: unknown) => finish(() => reject(reason)),
    );
  });
}

/** A sleep the abort can cut short, so a stale retry never outlives its draw. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new CorpusError('no_ghazal', 'the retry was aborted'));
  }
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      window.clearTimeout(timer);
      reject(new CorpusError('no_ghazal', 'the retry was aborted'));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

/**
 * One attempt (plus at most one automatic retry), with the plan's retry policy:
 * `unavailable` and `rate_limited` are retried **once** after `Retry-After` (or
 * 1.5 s); `no_ghazal` and `contract` go straight back to the UI. The retry's
 * wait is reported through `onRetry` so the surface can publish
 * `data-retry-wait` — the sleep is observable in the e2e without the component
 * owning a clock.
 */
async function attemptDraw(
  exclude: number | undefined,
  signal: AbortSignal,
  onRetry: (waitMs: number) => void,
): Promise<DrawResponse> {
  try {
    return await corpus.draw({ exclude, signal });
  } catch (reason) {
    const failure =
      reason instanceof CorpusError ? reason : new CorpusError('unavailable', 'the draw failed');
    const retryable = failure.code === 'unavailable' || failure.code === 'rate_limited';
    if (!retryable || signal.aborted) throw failure;

    const waitMs = failure.retryAfterMs ?? DEFAULT_RETRY_MS;
    onRetry(waitMs);
    await sleep(waitMs, signal);
    // Exactly one automatic retry: a second failure is the UI's to narrate.
    return await corpus.draw({ exclude, signal });
  }
}

/**
 * The draw controller: one attempt under one deadline. The deadline sits here,
 * around the whole attempt (retry included), so it holds for every adapter
 * rather than for one of them, and a hung promise can never strand the reader
 * on a ritual with no way back.
 */
async function requestDraw(
  exclude: number | undefined,
  signal: AbortSignal,
  onRetry: (waitMs: number) => void,
): Promise<DrawResponse> {
  return await withDeadline(attemptDraw(exclude, signal, onRetry), signal, drawDeadlineMs());
}

export default function Doorway({ base }: { base: string }) {
  const media: Media = {
    poster: `${base}assets/media/book-poster.jpg`,
    clip: clipUrl,
    still: `${base}assets/media/page-still.jpg`,
  };

  const [phase, setPhase] = useState<Phase>('idle');
  const [armed, setArmed] = useState(false);
  const [draw, setDraw] = useState<DrawResponse | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [failure, setFailure] = useState<CorpusErrorCode | null>(null);
  // `data-retry` / `data-retry-wait`: how many automatic retries the current
  // request has made, and the wait it honoured. A documented test surface, not
  // storage — a reload forgets both (R7).
  const [retries, setRetries] = useState(0);
  const [retryWait, setRetryWait] = useState(0);

  const clipRef = useRef<HTMLVideoElement | null>(null);
  const barRef = useRef<HTMLSpanElement | null>(null);
  const startedRef = useRef(false);
  // «رد کردن» during the loading state arrives before the draw has resolved;
  // the flag is what stops that draw from resurrecting the cinematic.
  const skippedRef = useRef(false);
  // R5 — the ritual runs once per page life. A ref, so a reload forgets it and
  // nothing is written anywhere; a redraw never consults it for playback
  // because a redraw never enters `begin` at all.
  const ritualDoneRef = useRef(false);
  // One controller per request: a newer request aborts the older, and unmount
  // aborts whatever is left.
  const controllerRef = useRef<AbortController | null>(null);
  // The record the page will show, readable by `skip` in the same task the draw
  // settles in. Without it a skip could ask the surface to enter `reading`
  // before React has re-rendered with the new `draw`, and the page would render
  // as an empty `.app` (PLAN § 4 Screen C has no reading state without a
  // record).
  const drawRef = useRef<DrawResponse | null>(null);
  // The doorway's own target: when the reader closes the book, focus goes back
  // to the only control that can open it again.
  const openRef = useRef<HTMLButtonElement | null>(null);

  /** The retry policy's own log, published on the surface for the e2e. */
  const noteRetry = useCallback((waitMs: number) => {
    setRetries((count) => count + 1);
    setRetryWait(waitMs);
  }, []);

  const enterReadingState = useCallback(() => {
    // No record, no page: a skip during a pending draw waits for the draw.
    if (!drawRef.current) return;
    ritualDoneRef.current = true;
    setPhase('reading');
  }, []);

  const begin = useCallback(async () => {
    // A second attempt while the ritual is already behind us is not a story we
    // tell again: the page is the surface from here on (R5).
    if (startedRef.current || ritualDoneRef.current) return;
    startedRef.current = true;
    skippedRef.current = false;
    setArmed(false);
    setFailure(null);
    setRetries(0);
    setRetryWait(0);
    setDrawing(true);

    // 400 ms is measured from the tap, whatever the draw costs.
    const requestedAt = Date.now();

    // The page is requested when the reader commits, never on load (R2, R18).
    const still = new Image();
    still.src = media.still;

    const reduced = prefersReducedMotion();

    // Screen A `loading`: the book stays shut for 400 ms while the clip buffers
    // behind it, «رد کردن» is already up, and the target is disabled. Under
    // reduced motion there is no such state and no clip at all (R4).
    if (!reduced) setPhase('loading');

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    let response: DrawResponse;
    try {
      response = assertDrawResponse(
        await requestDraw(undefined, controller.signal, noteRetry),
      );
    } catch (reason) {
      // Any failure — a canonical code, a contract violation, an unrecognised
      // rejection — leaves the book shut with one sentence and one way back.
      if (controller.signal.aborted) return;
      setFailure(failureCode(reason));
      // Every reset path clears the whole ritual state, not just the two flags
      // `begin` reads at entry: a skip during this draw may already have been
      // recorded, and a stale `ritualDoneRef` would make «تلاش دوباره» and
      // «گشودن دیوان» both no-ops forever (R12).
      startedRef.current = false;
      skippedRef.current = false;
      ritualDoneRef.current = false;
      setPhase('idle');
      return;
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setDrawing(false);
      }
    }

    // The draw lands at once; the page can be entered from here the moment the
    // reader skips, and the loading state is only what is left of the 400 ms.
    drawRef.current = response;
    setDraw(response);
    if (reduced || skippedRef.current) {
      enterReadingState();
      return;
    }

    const remaining = LOADING_MS - (Date.now() - requestedAt);
    if (remaining > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remaining));
    }
    if (skippedRef.current) return;
    setPhase('clip');
  }, [media.still, noteRetry, enterReadingState]);

  /**
   * One redraw, in place. The displayed `number` is the exclusion, the ritual
   * is not touched, and the same controller rule applies: asking again while a
   * draw is in flight aborts that draw and starts this one.
   */
  const run = useCallback(
    async (exclude: number) => {
      setFailure(null);
      setRetries(0);
      setRetryWait(0);
      setDrawing(true);

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      try {
        const response = assertDrawResponse(
          await requestDraw(exclude, controller.signal, noteRetry),
        );
        if (controller.signal.aborted) return;
        // A new object is the Page's cue to reset the field and its hint; the
        // reveal is already `settled` and is not re-entered (R19).
        drawRef.current = response;
        setDraw(response);
      } catch (reason) {
        // A stale request's failure belongs to a draw the reader already
        // replaced: drop it, and never announce an abort as an error.
        if (controller.signal.aborted) return;
        setFailure(failureCode(reason));
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setDrawing(false);
        }
      }
    },
    [noteRetry],
  );

  const redraw = useCallback(() => {
    if (!draw) return;
    void run(draw.ghazal.number);
  }, [draw, run]);

  const retryFromDoorway = useCallback(() => {
    startedRef.current = false;
    skippedRef.current = false;
    // Belt and braces with the failure path above: a retry from the shut book
    // must always be able to enter the ritual again.
    ritualDoneRef.current = false;
    void begin();
  }, [begin]);

  const enter = enterReadingState;

  /**
   * «بستن کتاب»: the ritual's own end. The reader is back at the shut book with
   * a fresh نیّت, the record is dropped (nothing is stored, R7), and the next
   * opening is a new ritual rather than a redraw. Focus lands on the doorway
   * target so the keyboard never falls back to the document.
   */
  const closeBook = useCallback(() => {
    controllerRef.current?.abort();
    startedRef.current = false;
    skippedRef.current = false;
    ritualDoneRef.current = false;
    drawRef.current = null;
    setDraw(null);
    setFailure(null);
    setDrawing(false);
    setPhase('idle');
    window.requestAnimationFrame(() => openRef.current?.focus({ preventScroll: true }));
  }, []);

  const skip = useCallback(() => {
    skippedRef.current = true;
    // A skip during a pending draw is an intent, not a page: the cinematic /
    // loading layer stays up until the record lands, and `begin` enters the
    // reading state the moment it does. A skip after the record has landed is
    // the page at once. Either way this never renders `.app` with no surface.
    if (drawRef.current) enterReadingState();
  }, [enterReadingState]);

  // Unmount aborts the draw in flight: nothing may resolve into a tree that is
  // gone, and nothing may be left retrying in the background.
  useEffect(() => () => controllerRef.current?.abort(), []);

  // `play()` returns a promise; a refusal (a blocked autoplay, a decode error)
  // is not an error state — it is the reading state (Screen B).
  useEffect(() => {
    if (phase === 'clip') clipRef.current?.play().catch(enter);
  }, [phase, enter]);

  // The hairline follows actual playback, not a timer: `timeupdate` writes one
  // custom property through the CSSOM (a CSSOM write is not a markup `style`
  // attribute, so R13 holds) and the fill is composited by `transform`.
  //
  // One monotonic line across the one clip: the shot boundaries are inside the
  // asset, so the bar can follow the video's own clock throughout.
  const trackProgress = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    const bar = barRef.current;
    if (!bar || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const played = Math.min(1, Math.max(0, video.currentTime / video.duration));
    bar.style.setProperty('--played', played.toFixed(4));
  }, []);

  if (phase === 'reading' && draw) {
    return (
      <Page
        draw={draw}
        media={media}
        base={base}
        drawing={drawing}
        failure={failure}
        retries={retries}
        retryWait={retryWait}
        onRedraw={redraw}
        onRetry={redraw}
        onCloseBook={closeBook}
      />
    );
  }

  // While the book is still shut the doorway is the surface; from the clip on,
  // the cinematic covers it. One tree for `loading` and `clip`, so the <video>
  // is mounted once — buffered during the loading state and played without a
  // second request.
  const loading = phase === 'loading';
  // Screen A `busy`: under reduced motion there is no 400 ms cinematic at all
  // (R4), but a slow draw must still be a state the reader can see and not an
  // enabled target that does nothing. `drawing` is the busy flag, and it stays
  // on the shut book — no `<video>`, no `.mp4`, no progress hairline.
  const busy = loading || drawing;
  const doorway = (
    <main className="doorway" aria-busy={busy ? 'true' : 'false'}>
      <img
        className="doorway__poster"
        src={media.poster}
        alt=""
        width={720}
        height={1280}
        loading="lazy"
      />
      <div className="doorway__vignette" aria-hidden="true" />
      <button
        ref={openRef}
        type="button"
        className="doorway__open"
        aria-label="گشودن دیوان"
        data-armed={armed ? 'true' : 'false'}
        disabled={busy}
        onPointerDown={() => setArmed(true)}
        onPointerUp={() => setArmed(false)}
        onPointerLeave={() => setArmed(false)}
        onPointerCancel={() => setArmed(false)}
        onBlur={() => setArmed(false)}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Enter') setArmed(true);
        }}
        onKeyUp={() => setArmed(false)}
        onClick={() => void begin()}
      />
      <div className="doorway__overlay">
        <div className="doorway__top">
          <div className="doorway__heading">
            <span className="doorway__ornament" aria-hidden="true">
              <svg viewBox="0 0 8 8" width="6" height="6" focusable="false">
                <path d="M4 0.6 L7.4 4 L4 7.4 L0.6 4 Z" fill="none" stroke="currentColor" strokeWidth="0.9" />
              </svg>
            </span>
            <h1 className="doorway__title">نیت کن</h1>
            <span className="doorway__ornament doorway__ornament--end" aria-hidden="true">
              <svg viewBox="0 0 8 8" width="6" height="6" focusable="false">
                <path d="M4 0.6 L7.4 4 L4 7.4 L0.6 4 Z" fill="none" stroke="currentColor" strokeWidth="0.9" />
              </svg>
            </span>
          </div>
        </div>
        <div className="doorway__bottom">
          <div className="doorway__band">
            {busy ? null : failure ? (
              <div className="doorway__failure">
                <p className="doorway__error" role="alert">
                  {FAILURE_TEXT[failure]}
                </p>
                <button type="button" className="doorway__retry" onClick={retryFromDoorway}>
                  تلاش دوباره
                </button>
              </div>
            ) : (
              <p className="doorway__intent">برای گشودن دیوان، هر جای صفحه را لمس کن</p>
            )}
            {/* The only other control on the night ground, and never while the
                book is busy: the loading state keeps one visible answer, and the
                cinematic's skip stays the next Tab stop. */}
            {busy ? null : (
              <div className="doorway__links">
                <a className="doorway__about" href="/درباره/">
                  درباره‌ی فال حافظ
                </a>
                <a className="doorway__ghazals" href="/ghazals/">
                  فهرست غزل‌ها
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );

  const cinematic = phase === 'loading' || phase === 'clip';

  return (
    <div className="app" data-phase={phase} data-retry={retries} data-retry-wait={retryWait}>
      {phase === 'idle' || loading ? doorway : null}
      {cinematic ? (
        <section className="cinematic" data-engaged={loading ? 'false' : 'true'} aria-label="گشودن کتاب">
          <button type="button" className="cinematic__skip" onClick={skip}>
            رد کردن
          </button>
          <div className="cinematic__progress" aria-hidden="true">
            <span ref={barRef} className="cinematic__progress-fill" />
          </div>
          <video
            ref={clipRef}
            className="cinematic__video"
            data-active={phase === 'clip' ? 'true' : 'false'}
            src={media.clip}
            poster={media.poster}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onTimeUpdate={trackProgress}
            onEnded={enter}
            onError={enter}
          />
        </section>
      ) : null}
    </div>
  );
}

/**
 * The manuscript page — Screen C of PLAN § 4, geometry from client/DESIGN.md
 * § The page surface.
 *
 * The still is the page, whole and never cropped; the body field is a fixed
 * rectangle (x 4–96 %, y 29–70.2 % of the page box, inside the measured
 * ornament-free 3.8–96.8 % × 28.8–70.4 %) and is the only scroll region: the
 * frame never moves and the text can never be painted on the ornament, because
 * the browser clips it at the field's rect. The running head sits above the
 * field in the narrower clear gap between the top sprays (x 24–76 %,
 * y 8.5 %), so the number stays at the top of the white space.
 *
 * Scroll reset contract for U5: the island hands this component a **new** `draw`
 * object on every draw, and the effect keyed on `draw` puts the field back at
 * the top and re-arms the overflow hint. A redraw therefore never leaves the
 * reader mid-page, and «فال دوباره» has nothing extra to call.
 *
 * Reveal (U3, R18/R19/R21): the page is painted in `preparing` — poetry
 * invisible, its final box already in place, no spinner — and the identifier
 * animates from entry, never from the gate. When the still has decoded and the
 * poetry's faces are loaded, one state advance starts the CSS stagger; the
 * surface reports that as `data-reveal="revealing"` and settles when the last
 * animation ends. Nothing about a re-render, a resize, a focus change or a
 * redraw re-enters that path: a ref guards the gate for this mount, and CSS
 * only animates in `preparing`/`revealing`.
 *
 * The two controls are in the flow. «فال دوباره» is U5's and runs `onRedraw`;
 * «ساخت تصویر» is U7's and opens the share sheet (islands/share-sheet.tsx,
 * a native `<dialog>` over the U6 composer). While a draw is in flight both
 * carry `aria-disabled` (rather than `disabled`, which would blur the control
 * the reader just pressed and drop their focus mid-flow). The error sentence
 * and «تلاش دوباره» join the same flow, below the controls, so the page keeps
 * its content and never becomes a skeleton (Screen C `drawing` / `error`).
 */

/**
 * The printed appendix opens almost every فال with the same vocative. Splitting
 * it out is presentation only — the words and their order are untouched — so
 * the oracle has a place to begin instead of arriving as one comma-chain
 * (critique F5). A prefix with no comma (a few entries) is left whole.
 */
function openWith(text: string): { call: string | null; rest: string } {
  const match = /^(ای [^،]{1,24}،)\s*/.exec(text);
  return match
    ? { call: match[1], rest: text.slice(match[0].length) }
    : { call: null, rest: text };
}

interface PageProps {
  draw: DrawResponse;
  media: Media;
  base: string;
  drawing: boolean;
  failure: CorpusErrorCode | null;
  retries: number;
  retryWait: number;
  onRedraw: () => void;
  onRetry: () => void;
  onCloseBook: () => void;
}

function Page({
  draw,
  media,
  base,
  drawing,
  failure,
  retries,
  retryWait,
  onRedraw,
  onRetry,
  onCloseBook,
}: PageProps) {
  const { ghazal, faal } = draw;
  const { call, rest } = openWith(faal.text);
  const audio = useGhazalAudio(ghazal.number, base);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const stillRef = useRef<HTMLImageElement | null>(null);
  const surfaceRef = useRef<HTMLElement | null>(null);
  const headRef = useRef<HTMLHeadingElement | null>(null);
  // The entry is not a redraw: the page has just moved under the reader, and
  // taking focus again at that moment would only interrupt them.
  const entryDraw = useRef(true);
  const [announcement, setAnnouncement] = useState('');
  const [overflow, setOverflow] = useState(false);
  const [hinted, setHinted] = useState(false);
  // The reading surface has two pages: the ghazal, and the فال the reader asks
  // for with «تعبیر غزل». The فال never shares the poem's page — the prose alone
  // fills the field — which is what lets every corpus ghazal sit on one page.
  const [view, setView] = useState<'ghazal' | 'faal'>('ghazal');
  // The sheet is a sibling of the page, not a child of the field: a modal
  // `<dialog>` lives in the top layer, and its state is the island's, so
  // opening it re-renders the foot without touching the poem or the reveal.
  const [sharing, setSharing] = useState(false);

  // Export discovery (owner, 2026-12-21). Nothing here draws or exports; both
  // entry points call the one `setSharing(true)` and the sheet does the rest.
  //
  // - `invite` is the فال page's suggestion; it is born from a timer, never
  //   from the sheet, and it is not rendered on the ghazal side.
  // - `inviteDone` / `sheetSeen` are the reading session's (a page-life ref, so
  //   a reload forgets them, and «بستن کتاب» starts a new session).
  // - `inviteOff` is the one remembered preference; `inviteOptOut` is the card's
  //   own checkbox, which writes nothing on its own.
  const [invite, setInvite] = useState(false);
  const [inviteOptOut, setInviteOptOut] = useState(false);
  const [inviteOff, setInviteOff] = useState(readInviteOptOut);
  const inviteDone = useRef(false);
  const sheetSeen = useRef(false);
  // The foot's export control is the sheet's opener whenever the invitation's
  // own CTA is pressed: the invitation leaves the DOM, so focus belongs on a
  // control that will still exist when the modal closes.
  const shareRef = useRef<HTMLButtonElement | null>(null);
  // The actual preview of the template the sheet opens on, fetched from the
  // manifests rather than named here (R11): one real thumbnail, no second
  // drawing of one, and no template id in this bundle.
  const [exportThumb, setExportThumb] = useState<string | null>(null);

  // Reduced motion is settled *before* the poetry's first paint: no gate, no
  // keyframes, no attribute change to observe (R4, DESIGN § Reveal).
  const [reveal, setReveal] = useState<Reveal>(() =>
    prefersReducedMotion() ? 'settled' : 'preparing',
  );
  const gateArmed = useRef(false);

  useEffect(() => {
    if (fieldRef.current) fieldRef.current.scrollTop = 0;
    setHinted(false);
    // The side of the sheet is the reader's, not the draw's: a redraw from the
    // فال page stays on the فال page, so the new interpretation is what they
    // asked for (critique F4). Only «بازگشت به غزل» turns back.
  }, [draw]);

  // R15 and DESIGN.md § Accessibility decisions: «فال دوباره» is an event the
  // reader cannot see the edge of — the poem changes in place, with no reload
  // and no new page — so the new فال is announced politely and focus moves to
  // the ghazal heading. `preventScroll` keeps the document where the reader
  // left it; the field's own reset above is what puts the poem back at its top.
  // The first draw is skipped: that one is the entry into the page.
  useEffect(() => {
    if (entryDraw.current) {
      entryDraw.current = false;
      return;
    }
    setAnnouncement(`فال تازه، غزل شمارهٔ ${faDigits(ghazal.number)}`);
    headRef.current?.focus({ preventScroll: true });
  }, [draw, ghazal.number]);

  // R18 — the gate. `img.decode()` waits for the still (a still that fails
  // resolves and reveals on the `--paper` ground); `document.fonts.ready`
  // waits for the poetry's faces, so no couplet is ever painted in the fallback
  // and `font-display: swap` is never what makes the poem legible. Both must
  // settle; the slower one decides.
  //
  // The ref is R19's guard: this component is re-rendered by a resize, a
  // focus-driven hint change and every redraw, and none of them may re-open the
  // gate or restart the stagger.
  useEffect(() => {
    if (gateArmed.current) return;
    gateArmed.current = true;
    if (reveal === 'settled') return; // reduced motion: already final

    let cancelled = false;
    const still = stillRef.current;
    const decoded = still
      ? still.decode().catch(() => undefined)
      : Promise.resolve(undefined);
    const fonts: Promise<unknown> =
      typeof document !== 'undefined' && document.fonts ? document.fonts.ready : Promise.resolve();

    void Promise.all([decoded, fonts]).then(() => {
      if (!cancelled) setReveal('revealing');
    });

    return () => {
      cancelled = true;
    };
  }, [reveal]);

  // Once the stagger is running, read the animations the stylesheet created and
  // settle when the last one ends. Reading the browser's own list keeps this in
  // step with the CSS delays instead of repeating them here.
  useEffect(() => {
    if (reveal !== 'revealing') return;
    const surface = surfaceRef.current;
    if (!surface) {
      setReveal('settled');
      return;
    }

    let cancelled = false;
    const settle = () => {
      if (!cancelled) setReveal('settled');
    };
    const running = surface.getAnimations({ subtree: true });
    void Promise.allSettled(running.map((animation) => animation.finished)).then(settle);
    const guard = window.setTimeout(settle, SETTLE_GUARD_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(guard);
    };
  }, [reveal]);

  const measure = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    // Fitting before the verse face has arrived would measure the fallback and
    // then resize the poem under the reader at the swap. The gate keeps the
    // page unseen until `fonts.ready`, and that promise's `measure` is the
    // first fit the reader can see.
    if (document.fonts.status === 'loaded') fitVerse(field);
    // A few pixels of slack: sub-pixel line boxes are not a scroll affordance.
    setOverflow(field.scrollHeight - field.clientHeight > 4);
  }, []);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    // Measure before the first paint: the overflow hint is the first line of
    // the flow, so inserting it after paint would push the poem down by a line
    // — a layout shift the reader can see at the very moment the page arrives.
    // `useLayoutEffect` puts it in the first frame instead.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    // A web font swap changes the content height without resizing the field.
    void document.fonts.ready.then(measure).catch(() => undefined);
    return () => observer.disconnect();
  }, [measure, draw]);

  // Turning to the فال page replaces the field's content, so the overflow
  // answer belongs to the new page, not the poem's.
  useLayoutEffect(() => {
    measure();
  }, [measure, view]);

  // Turning the page: the reader asked for the other side of the sheet. It is
  // the same reading surface, so focus returns to the heading and the heading
  // itself says which side arrived (R15). No reveal replays.
  //
  // One announcement channel per turn (critique F16): the heading takes focus
  // and is read; the live region is cleared rather than repeating the same
  // words. It stays the redraw's channel.
  const turnTo = useCallback((next: 'ghazal' | 'faal', push = true) => {
    setView(next);
    setHinted(false);
    setAnnouncement('');
    if (fieldRef.current) fieldRef.current.scrollTop = 0;
    // The turn is a page turn the browser's Back should undo (critique F3).
    // The draw stays URL-less — `pushState` writes state only, never a path — so
    // the sitemap, the canonical and the "no per-ghazal route" rule all hold.
    if (push) {
      const state = window.history.state as { faalView?: string } | null;
      if (state?.faalView !== next) {
        window.history.pushState({ ...(state ?? {}), faalView: next }, '');
      }
    }
    headRef.current?.focus({ preventScroll: true });
  }, []);

  // Retiring the card is one operation: it never comes back this session, and
  // if the reader had checked «دوباره نشان نده» that is the one thing written
  // to storage. Checking the box alone writes nothing — a reader who checks it
  // and then keeps reading has not asked to stop the suggestion, and opening the
  // sheet from the foot is not an opt-out either.
  const settleInvite = useCallback(() => {
    inviteDone.current = true;
    setInvite(false);
    if (inviteOptOut) {
      writeInviteOptOut();
      setInviteOff(true);
    }
  }, [inviteOptOut]);

  const dismissInvite = useCallback(() => {
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && active.closest('.invite') !== null;
    settleInvite();
    // The card's close button leaves with it; the heading is the page's stable
    // focus target, and `preventScroll` keeps the interpretation where it was.
    if (inside) {
      window.requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }));
    }
  }, [settleInvite]);

  // The one share door. Wherever it is pressed, the same sheet opens; the
  // invitation is retired and the foot's control is made the opener first, so
  // the modal's return-of-focus lands on a control that still exists.
  const openSheet = useCallback(
    (fromInvite = false) => {
      if (drawing) return;
      sheetSeen.current = true;
      if (fromInvite) shareRef.current?.focus({ preventScroll: true });
      if (invite) settleInvite();
      setSharing(true);
    },
    [drawing, invite, settleInvite],
  );

  // One thumbnail for both entry points: the manifest's own preview of the
  // template the sheet opens on. A failed fetch costs the picture, never the
  // control — both entry points still open the sheet.
  useEffect(() => {
    let cancelled = false;
    void loadDefaultPreview({ base })
      .then((preview) => {
        if (!cancelled) setExportThumb(templateUrl(base, preview));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [base]);

  // The trigger: ten seconds on the فال page, never on the poem, never after the
  // sheet has been opened, and cancelled the moment the page turns back before
  // it fires. `inviteDone` makes it one suggestion per reading session.
  useEffect(() => {
    if (view !== 'faal' || inviteOff || inviteDone.current || sheetSeen.current) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || inviteDone.current || sheetSeen.current) return;
      inviteDone.current = true;
      setInvite(true);
    }, inviteDelayMs());
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [view, inviteOff]);

  // Belt and braces: any route into the sheet marks the session as shared, and a
  // card that is already up comes down rather than sitting under the dialog.
  useEffect(() => {
    if (!sharing) return;
    sheetSeen.current = true;
    if (invite) settleInvite();
  }, [sharing, invite, settleInvite]);

  // The seeded entry is this page as it arrived: the poem. Back from the فال
  // page therefore turns the sheet instead of leaving the site, and Back from
  // the poem still leaves — there is no further history the site owns.
  useEffect(() => {
    const state = window.history.state as { faalView?: string } | null;
    if (state?.faalView !== 'ghazal') {
      window.history.replaceState({ ...(state ?? {}), faalView: 'ghazal' }, '');
    }
  }, []);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const next = (event.state as { faalView?: unknown } | null)?.faalView;
      turnTo(next === 'faal' ? 'faal' : 'ghazal', false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [turnTo]);

  // One passive listener, removed with the hint: the hint is shown once per
  // reading and never comes back. The draw's own reset writes `scrollTop = 0`
  // and emits a scroll event; that is not the reader, so only a move away from
  // the top counts — otherwise every redraw would silently swallow the hint its
  // own reset produced.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || !overflow || hinted) return;
    const onScroll = () => {
      if (field.scrollTop === 0) return;
      setHinted(true);
    };
    field.addEventListener('scroll', onScroll, { passive: true });
    return () => field.removeEventListener('scroll', onScroll);
  }, [overflow, hinted]);

  return (
    <div
      className="app"
      data-phase="reading"
      data-drawing={drawing ? 'true' : 'false'}
      data-retry={retries}
      data-retry-wait={retryWait}
    >
      {/* Always present and always empty on entry, so a redraw is a text change
          inside one live region rather than a node the reader never hears. */}
      <p className="page__live" role="status" aria-live="polite">
        {announcement}
      </p>
      <main
        className="reading"
        data-reveal={reveal}
        data-view={view}
        data-player={audio.open ? 'open' : 'closed'}
        ref={surfaceRef}
      >
        <article className="page">
          <img
            ref={stillRef}
            className="page__still"
            src={media.still}
            alt=""
            width={1280}
            height={2276}
            decoding="async"
          />
          <div className="page__folio">
            <h1 className="page__head" id="page-head" ref={headRef} tabIndex={-1}>
              <span className="page__number">غزل شمارهٔ {faDigits(ghazal.number)}</span>
              {view === 'faal' ? (
                <span className="page__title">تعبیر غزل</span>
              ) : ghazal.title ? (
                <span className="page__title">{ghazal.title}</span>
              ) : null}
            </h1>
          </div>
          <div
            ref={fieldRef}
            className="page__field"
            role="region"
            /* The field is named by the heading it sits under, not by a second
               copy of the same words (critique F18): one visible name, cited. */
            aria-labelledby="page-head"
            aria-busy={drawing ? 'true' : 'false'}
            /* A scroll container is a Tab stop because the keyboard must be able
               to scroll it; when the record fits, the stop does nothing and the
               reader pays a tab for it (critique F20). */
            tabIndex={overflow ? 0 : -1}
            data-overflow={overflow ? 'true' : 'false'}
          >
            <div className="page__flow">
              <p className="page__portrait">برای خواندن، گوشی را عمودی بگیرید</p>
              {overflow && !hinted ? (
                <p className="page__hint" aria-hidden="true">
                  برای خواندن، درون صفحه بکشید
                </p>
              ) : null}
              {view === 'ghazal' ? (
                <div className="page__couplets">
                  {ghazal.couplets.map((couplet: Couplet, index: number) => (
                    <div className="couplet" key={index}>
                      <span className="couplet__line">{couplet.first}</span>
                      <span className="couplet__line">{couplet.second}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="page__faal">
                  <p className="page__faal-text">
                    {call ? (
                      <>
                        <span className="page__faal-call">{call}</span> {rest}
                      </>
                    ) : (
                      faal.text
                    )}
                  </p>
                  {/* The invitation (owner, 2026-12-21): a suggestion, in the
                      field's own flow after the oracle, so it can never cover a
                      line of it and never floats over the colophon. It is born
                      ten seconds after this side of the sheet became active,
                      only once, and only if the sheet has not been opened. */}
                  {invite ? (
                    <aside className="invite" aria-labelledby="invite-title">
                      {exportThumb ? (
                        <span className="invite__preview" aria-hidden="true">
                          <img
                            src={exportThumb}
                            alt=""
                            width={180}
                            height={320}
                            loading="lazy"
                            decoding="async"
                          />
                        </span>
                      ) : null}
                      <div className="invite__body">
                        <h2 className="invite__title" id="invite-title">
                          فال قشنگت رو نگه دار
                          <span className="invite__spark" aria-hidden="true">
                            {' '}
                            ✨
                          </span>
                        </h2>
                        <p className="invite__text">
                          به شکل یک تصویر زیبا ذخیره یا به اشتراک بگذار
                        </p>
                      </div>
                      <div className="invite__actions">
                        <button
                          type="button"
                          className="invite__cta"
                          aria-disabled={drawing ? 'true' : undefined}
                          onClick={() => openSheet(true)}
                        >
                          ساخت تصویر فال
                        </button>
                        <label className="invite__optout">
                          <input
                            type="checkbox"
                            checked={inviteOptOut}
                            onChange={(event) =>
                              setInviteOptOut(event.currentTarget.checked)
                            }
                          />
                          <span className="invite__optout-box" aria-hidden="true" />
                          <span className="invite__optout-label">دوباره نشان نده</span>
                        </label>
                      </div>
                      <button
                        type="button"
                        className="invite__close"
                        aria-label="بستن پیشنهاد"
                        onClick={dismissInvite}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <path
                            d="M6 6l12 12M18 6 6 18"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                        </svg>
                      </button>
                    </aside>
                  ) : null}
                  {/* The end of the ritual, after the last line the reader was
                      given (critique F11). Quiet: no gold, one hairline. */}
                  <button type="button" className="page__close" onClick={onCloseBook}>
                    بستن کتاب
                  </button>
                </div>
              )}
            </div>
          </div>
          {/* The foot is the fixed colophon in the clear band above the bottom
              sprays: the controls only, no caption (owner, 2026-12-19). It is
              the reveal's only focusable step. `inert` is the gate — not
              `visibility`, which used to make the step appear fully painted at
              the last frame instead of fading (DESIGN.md § Reveal step 6).
              Until the surface is `settled` the foot cannot take focus or a
              press, so no ring can paint on an ancestor that is invisible or
              half-faded (R15). */}
          <footer className="page__foot" inert={reveal !== 'settled'}>
            <AudioElement audio={audio} />
            <div className="page__controls">
              {view === 'ghazal' ? (
                <>
                  <button
                    type="button"
                    className="page__control"
                    aria-disabled={drawing ? 'true' : undefined}
                    onClick={() => {
                      if (drawing) return;
                      turnTo('faal');
                    }}
                  >
                    تعبیر غزل
                  </button>
                  <AudioPlayButton audio={audio} disabled={drawing} />
                  <button
                    ref={shareRef}
                    type="button"
                    className="page__control page__control--primary page__control--export"
                    aria-disabled={drawing ? 'true' : undefined}
                    onClick={() => openSheet()}
                  >
                    {exportThumb ? (
                      <img
                        className="page__export-thumb"
                        src={exportThumb}
                        alt=""
                        width={180}
                        height={320}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : null}
                    <span className="page__control-label">ساخت تصویر فال</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="page__control"
                    onClick={() => turnTo('ghazal')}
                  >
                    بازگشت به غزل
                  </button>
                  <button
                    type="button"
                    className="page__control page__control--redraw"
                    aria-disabled={drawing ? 'true' : undefined}
                    onClick={onRedraw}
                  >
                    فال دوباره
                  </button>
                  <button
                    ref={shareRef}
                    type="button"
                    className="page__control page__control--primary"
                    aria-disabled={drawing ? 'true' : undefined}
                    onClick={() => openSheet()}
                  >
                    ساخت تصویر فال
                  </button>
                </>
              )}
            </div>
            {/* One quiet line under the colophon, only where the sheet is wide
                enough that it cannot crowd the controls or the ornament. It is
                the sentence the control's new label implies; narrow phones drop
                it rather than take a line from the poem. */}
            {view === 'ghazal' ? (
              <p className="page__export-note">فال خودت رو به یک تصویر زیبا تبدیل کن</p>
            ) : null}
            {/* Screen C `error`: the content above is kept, the sentence and
                the way back sit at the end of the same colophon. */}
            {failure ? (
              <div className="page__failure">
                <p className="page__error" role="alert">
                  {FAILURE_TEXT[failure]}
                </p>
                <button
                  type="button"
                  className="page__control page__control--retry"
                  onClick={onRetry}
                >
                  تلاش دوباره
                </button>
              </div>
            ) : null}
          </footer>
        </article>
      </main>
      <AudioPlayerBar audio={audio} />
      <ShareSheet
        open={sharing}
        record={draw}
        base={base}
        onClose={() => setSharing(false)}
      />
    </div>
  );
}
