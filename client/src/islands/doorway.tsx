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
// ritual flag and retry (U5), the decode-and-fonts reveal gate (U3), doorway
// motion and the 400 ms loading state (U4). Ugly is fine; fake is not — the
// reading state prints one real fixture ghazal and its فال, and a draw that
// violates the contract shuts the book instead of rendering half a page.
//
// Media derivatives are committed artifacts, never built at runtime; the exact
// encode commands are recorded in CONVENTIONS.md § Media.
//
// No inline styling anywhere: the production CSP is `style-src 'self'` and a
// markup `style` attribute is a violation, so every rule below lives in
// styles/app.css and every dynamic value is a data attribute.

import { useCallback, useEffect, useRef, useState } from 'react';
import { fixturesCorpus } from '../corpus/fixtures';
import { CorpusError, type Couplet, type DrawResponse } from '../corpus/types';

type Phase = 'idle' | 'clip1' | 'clip2' | 'reading';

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

function Page({ draw, media }: { draw: DrawResponse; media: Media }) {
  const { ghazal, faal } = draw;
  return (
    <div className="app" data-phase="reading">
      <main className="reading">
        <article className="page">
          <img
            className="page__still"
            src={media.still}
            alt=""
            width={1280}
            height={2276}
            decoding="async"
          />
          <div className="page__field" role="region" aria-label="غزل" tabIndex={0}>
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
              <p className="page__source">{SOURCE_LABELS[faal.source]}</p>
            </div>
            <footer className="page__foot">
              <a className="page__attribution" href={ghazal.attribution.url}>
                متن از گنجور
              </a>
              <span className="page__edition" dir="ltr">
                {ghazal.attribution.edition}
              </span>
            </footer>
          </div>
        </article>
      </main>
    </div>
  );
}
