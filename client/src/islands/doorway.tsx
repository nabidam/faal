// The doorway island — KJ1 to KJ3, with U4's doorway motion and cinematic.
//
//   idle ──tap──▶ loading (400 ms) ──▶ clip1 ──end──▶ clip2 ──end──▶ reading
//                    └────────── skip / refused / reduced motion ──────▶ reading
//
// What this unit owes the kernel journey, and what the e2e asserts:
// nothing is fetched at load (R2) — the poster is a plain <img>, no <video>
// exists and no .mp4 is requested until the tap; the tap starts the first clip
// muted and inline, its end starts the second, its end enters the reading
// state; «رد کردن» is a real 44×44 button, first in DOM order, on screen from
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
// - **cinematic** — clip one, then clip two which is mounted (so its `src` is
//   set and it buffers) the moment clip one starts, never at load; a 2 px gold
//   hairline whose length follows actual playback; no audio, no controls, no
//   PiP; both elements leave the DOM on entry, so a skip is clean.
//
// Nothing on the night ground animates on its own: no infinite keyframes, no
// gradient, no drifting glow. The only motion before the cinematic is the
// press's own 180 ms transform, and it is off under reduced motion.
//
// What it deliberately does not own yet: the draw state machine, `exclude`, the
// ritual flag and retry (U5), the share surface (U6/U7). Ugly is fine; fake is
// not — the reading state prints one real fixture ghazal and its فال, and a
// draw that violates the contract shuts the book instead of rendering half a
// page.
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
import { fixturesCorpus } from '../corpus/fixtures';
import { CorpusError, type Couplet, type DrawResponse } from '../corpus/types';

type Phase = 'idle' | 'loading' | 'clip1' | 'clip2' | 'reading';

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
  first: string;
  second: string;
  still: string;
}

/** Persian digits are a rendering concern; the corpus stores Latin ones. */
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

/** One label per `faal.source` — «روایت کهن» is the term docs/SOURCES.md uses. */
const SOURCE_LABELS: Record<DrawResponse['faal']['source'], string> = {
  recovered: 'روایت کهن',
  authored: 'نگارش تازه',
};

export default function Doorway({ base }: { base: string }) {
  const media: Media = {
    poster: `${base}assets/media/book-poster.jpg`,
    first: `${base}assets/media/first.mp4`,
    second: `${base}assets/media/second.mp4`,
    still: `${base}assets/media/page-still.jpg`,
  };

  const [phase, setPhase] = useState<Phase>('idle');
  const [armed, setArmed] = useState(false);
  const [draw, setDraw] = useState<DrawResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstRef = useRef<HTMLVideoElement | null>(null);
  const secondRef = useRef<HTMLVideoElement | null>(null);
  const barRef = useRef<HTMLSpanElement | null>(null);
  const startedRef = useRef(false);
  // «رد کردن» during the loading state arrives before the draw has resolved;
  // the flag is what stops that draw from resurrecting the cinematic.
  const skippedRef = useRef(false);

  const begin = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    skippedRef.current = false;
    setArmed(false);
    setError(null);

    // 400 ms is measured from the tap, whatever the draw costs.
    const requestedAt = Date.now();

    // The page is requested when the reader commits, never on load (R2, R18).
    const still = new Image();
    still.src = media.still;

    const reduced = prefersReducedMotion();

    // Screen A `loading`: the book stays shut for 400 ms while clip one buffers
    // behind it, «رد کردن» is already up, and the target is disabled. Under
    // reduced motion there is no such state and no clip at all (R4).
    if (!reduced) setPhase('loading');

    let response: DrawResponse;
    try {
      response = await fixturesCorpus.draw();
    } catch (reason) {
      // A contract violation (or any other failure) leaves the book shut.
      // Codes are canonical; this sentence is the whole UI-facing message.
      const code = reason instanceof CorpusError ? reason.code : 'unavailable';
      setError(
        code === 'contract'
          ? 'فال این بار درست نیامد. دوباره بکوشید.'
          : 'فال نیامد. دوباره بکوشید.',
      );
      startedRef.current = false;
      skippedRef.current = false;
      setPhase('idle');
      return;
    }

    // The draw lands at once; the page can be entered from here the moment the
    // reader skips, and the loading state is only what is left of the 400 ms.
    setDraw(response);
    if (reduced || skippedRef.current) {
      setPhase('reading');
      return;
    }

    const remaining = LOADING_MS - (Date.now() - requestedAt);
    if (remaining > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remaining));
    }
    if (skippedRef.current) return;
    setPhase('clip1');
  }, [media.still]);

  const enter = useCallback(() => setPhase('reading'), []);

  const skip = useCallback(() => {
    skippedRef.current = true;
    // The draw is a microtask away and `begin` has already stored it, so a skip
    // during the 400 ms is the page at once; if it ever arrives first, the
    // island holds the night ground rather than flashing the shut book again.
    setPhase('reading');
  }, []);

  // `play()` returns a promise; a refusal (a blocked autoplay, a decode error)
  // is not an error state — it is the reading state (Screen B).
  useEffect(() => {
    if (phase === 'clip1') {
      firstRef.current?.play().catch(enter);
    } else if (phase === 'clip2') {
      secondRef.current?.play().catch(enter);
    }
  }, [phase, enter]);

  // The hairline follows actual playback, not a timer: `timeupdate` writes one
  // custom property through the CSSOM (a CSSOM write is not a markup `style`
  // attribute, so R13 holds) and the fill is composited by `transform`.
  //
  // The two clips are each half the ritual, so the bar is one monotonic line
  // across them: clip one fills 0–50 %, clip two 50–100 %, both by their own
  // `currentTime / duration`. Both shipped clips are 5 s, so the rate is even.
  const trackProgress = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    const bar = barRef.current;
    if (!bar || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const local = Math.min(1, Math.max(0, video.currentTime / video.duration));
    const played = video === secondRef.current ? 0.5 + local * 0.5 : local * 0.5;
    bar.style.setProperty('--played', played.toFixed(4));
  }, []);

  if (phase === 'reading' && draw) {
    return <Page draw={draw} media={media} />;
  }

  // While the book is still shut the doorway is the surface; from clip one on,
  // the cinematic covers it. One tree for `loading`, `clip1` and `clip2`, so
  // the first <video> is mounted once — buffered during the loading state and
  // played without a second request.
  const loading = phase === 'loading';
  const doorway = (
    <main className="doorway" aria-busy={loading ? 'true' : 'false'}>
      <h1 className="doorway__title">فال حافظ</h1>
      <img
        className="doorway__poster"
        src={media.poster}
        alt=""
        width={720}
        height={1280}
        loading="lazy"
      />
      <p className="doorway__intent">نیّتت را در دل بگیر، سپس کتاب را بگشا</p>
      <button
        type="button"
        className="doorway__open"
        data-armed={armed ? 'true' : 'false'}
        disabled={loading}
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
      >
        گشودن دیوان
      </button>
      {loading ? (
        <p className="doorway__loading" role="status">
          کتاب گشوده می‌شود…
        </p>
      ) : null}
      {error ? (
        <p className="doorway__error" role="alert">
          {error}
        </p>
      ) : null}
    </main>
  );

  const cinematic = phase === 'loading' || phase === 'clip1' || phase === 'clip2';

  return (
    <div className="app" data-phase={phase}>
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
            ref={firstRef}
            className="cinematic__video"
            data-active={phase === 'clip1' ? 'true' : 'false'}
            src={media.first}
            poster={media.poster}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onTimeUpdate={trackProgress}
            onEnded={() => setPhase('clip2')}
            onError={enter}
          />
          {/* Clip two is mounted — its `src` set, its bytes fetched — the
              moment clip one starts, never at load (R2/R3). */}
          {phase === 'clip1' || phase === 'clip2' ? (
            <video
              ref={secondRef}
              className="cinematic__video"
              data-active={phase === 'clip2' ? 'true' : 'false'}
              src={media.second}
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
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/**
 * The manuscript page — Screen C of PLAN § 4, geometry from client/DESIGN.md
 * § The page surface.
 *
 * The still is the page, whole and never cropped; the field is a fixed
 * rectangle over its blank centre (x 25.5–77.5 %, y 23–78.5 % of the page
 * box, i.e. inside the measured ornament-free 25.8–77.4 % × 23.2–78.6 %) and
 * is the only scroll region: the frame never moves and the text can never be
 * painted on the ornament, because the browser clips it at the field's rect.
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
 * animation ends. Nothing about a re-render, a resize, a focus change or (U5) a
 * redraw re-enters that path: a ref guards the gate for this mount, and CSS
 * only animates in `preparing`/`revealing`.
 *
 * The two controls are in the flow, focusable, and deliberately unwired: U5
 * owns the draw and U6 the share sheet.
 */
function Page({ draw, media }: { draw: DrawResponse; media: Media }) {
  const { ghazal, faal } = draw;
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const stillRef = useRef<HTMLImageElement | null>(null);
  const surfaceRef = useRef<HTMLElement | null>(null);
  const [overflow, setOverflow] = useState(false);
  const [hinted, setHinted] = useState(false);

  // Reduced motion is settled *before* the poetry's first paint: no gate, no
  // keyframes, no attribute change to observe (R4, DESIGN § Reveal).
  const [reveal, setReveal] = useState<Reveal>(() =>
    prefersReducedMotion() ? 'settled' : 'preparing',
  );
  const gateArmed = useRef(false);

  useEffect(() => {
    if (fieldRef.current) fieldRef.current.scrollTop = 0;
    setHinted(false);
  }, [draw]);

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
    // A few pixels of slack: sub-pixel line boxes are not a scroll affordance.
    setOverflow(field.scrollHeight - field.clientHeight > 4);
  }, []);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    // Measure before the first paint: the overflow hint is the first line of
    // the flow, so inserting it after paint would push the head and the poem
    // down by a line — a layout shift the reader can see at the very moment the
    // page arrives. `useLayoutEffect` puts it in the first frame instead.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    // A web font swap changes the content height without resizing the field.
    void document.fonts.ready.then(measure).catch(() => undefined);
    return () => observer.disconnect();
  }, [measure, draw]);

  // One passive listener, removed with the hint: the hint is shown once per
  // reading and never comes back.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || !overflow || hinted) return;
    const onScroll = () => setHinted(true);
    field.addEventListener('scroll', onScroll, { passive: true });
    return () => field.removeEventListener('scroll', onScroll);
  }, [overflow, hinted]);

  return (
    <div className="app" data-phase="reading">
      <main className="reading" data-reveal={reveal} ref={surfaceRef}>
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
          <div
            ref={fieldRef}
            className="page__field"
            role="region"
            aria-label="غزل"
            tabIndex={0}
            data-overflow={overflow ? 'true' : 'false'}
          >
            <div className="page__flow">
              <p className="page__portrait">برای خواندن، گوشی را عمودی بگیرید</p>
              {overflow && !hinted ? (
                <p className="page__hint" aria-hidden="true">
                  برای خواندن، درون صفحه بکشید
                </p>
              ) : null}
              <h1 className="page__head">
                <span className="page__number">غزل شمارهٔ {faDigits(ghazal.number)}</span>
                {ghazal.title ? <span className="page__title">{ghazal.title}</span> : null}
              </h1>
              <div className="page__couplets">
                {ghazal.couplets.map((couplet: Couplet, index: number) => (
                  <div className="couplet" key={index}>
                    <span className="couplet__line">{couplet.first}</span>
                    <span className="couplet__line">{couplet.second}</span>
                  </div>
                ))}
              </div>
              <div className="page__faal">
                <p className="page__faal-text">{faal.text}</p>
              </div>
              <footer className="page__foot">
                <p className="page__meta">
                  <a className="page__attribution" href={ghazal.attribution.url}>
                    متن از گنجور
                  </a>
                  <span className="page__source">{SOURCE_LABELS[faal.source]}</span>
                  <span className="page__edition" dir="ltr">
                    {ghazal.attribution.edition}
                  </span>
                </p>
                <div className="page__controls">
                  <button type="button" className="page__control">
                    فال دوباره
                  </button>
                  <button type="button" className="page__control page__control--primary">
                    ساخت تصویر
                  </button>
                </div>
              </footer>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
