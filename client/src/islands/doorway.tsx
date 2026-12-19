// The doorway island — KJ1 to KJ3, the walking skeleton.
//
//   idle ──tap──▶ clip1 ──end──▶ clip2 ──end──▶ reading
//                   └──────── skip / refused / reduced motion ─────▶ reading
//
// What this unit owes the kernel journey, and what the kernel e2e asserts:
// nothing is fetched at load (R2) — the poster is a plain <img>, no <video>
// exists and no .mp4 is requested until the tap; the tap starts the first clip
// muted and inline, its end starts the second, its end enters the reading
// state; «رد کردن» is a real 44×44 button, first in DOM order, on screen from
// the first frame of the cinematic. The still is requested at the tap, not at
// load (R18's fetch half). A refusal from `play()` and `prefers-reduced-motion:
// reduce` both go straight to the page, and the reduced-motion path never
// requests an .mp4 at all (R4).
//
// What it deliberately does not own yet: the draw state machine, `exclude`, the
// ritual flag and retry (U5), doorway motion and the 400 ms loading state (U4).
// Ugly is fine; fake is not — the reading state prints one real fixture ghazal
// and its فال, and a draw that violates the contract shuts the book instead of
// rendering half a page.
//
// Media derivatives are committed artifacts, never built at runtime; the exact
// encode commands are recorded in CONVENTIONS.md § Media.
//
// No inline styling anywhere: the production CSP is `style-src 'self'` and a
// markup `style` attribute is a violation, so every rule below lives in
// styles/app.css and every dynamic value is a data attribute.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fixturesCorpus } from '../corpus/fixtures';
import { CorpusError, type Couplet, type DrawResponse } from '../corpus/types';

type Phase = 'idle' | 'clip1' | 'clip2' | 'reading';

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
  const [draw, setDraw] = useState<DrawResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstRef = useRef<HTMLVideoElement | null>(null);
  const secondRef = useRef<HTMLVideoElement | null>(null);
  const startedRef = useRef(false);

  const begin = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setError(null);

    // The page is requested when the reader commits, never on load (R2, R18).
    const still = new Image();
    still.src = media.still;

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    try {
      const response = await fixturesCorpus.draw();
      setDraw(response);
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
      return;
    }

    setPhase(reduced ? 'reading' : 'clip1');
  }, [media.still]);

  const skip = useCallback(() => setPhase('reading'), []);

  // `play()` returns a promise; a refusal (no gesture, muted autoplay off, a
  // decode error) is not an error state — it is the reading state.
  useEffect(() => {
    if (phase === 'clip1') {
      firstRef.current?.play().catch(() => setPhase('reading'));
    } else if (phase === 'clip2') {
      secondRef.current?.play().catch(() => setPhase('reading'));
    }
  }, [phase]);

  if (phase === 'reading' && draw) {
    return <Page draw={draw} media={media} />;
  }

  if (phase === 'clip1' || phase === 'clip2') {
    return (
      <div className="app" data-phase={phase}>
        <section className="cinematic" aria-label="گشودن کتاب">
          <button type="button" className="cinematic__skip" onClick={skip}>
            رد کردن
          </button>
          <video
            ref={firstRef}
            className="cinematic__video"
            data-active={phase === 'clip1'}
            src={media.first}
            poster={media.poster}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onEnded={() => setPhase('clip2')}
            onError={() => setPhase('reading')}
          />
          <video
            ref={secondRef}
            className="cinematic__video"
            data-active={phase === 'clip2'}
            src={media.second}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onEnded={() => setPhase('reading')}
            onError={() => setPhase('reading')}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="app" data-phase="idle">
      <main className="doorway">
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
        <button type="button" className="doorway__open" onClick={begin}>
          گشودن دیوان
        </button>
        {error ? (
          <p className="doorway__error" role="alert">
            {error}
          </p>
        ) : null}
      </main>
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
