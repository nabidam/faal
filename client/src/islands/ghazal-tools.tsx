// Dedicated tools island for `/ghazal/<n>/` reading pages.
//
// Deliberately separate from `doorway.tsx` (the Faal draw ritual on `/`) so
// future ghazal-page features can evolve here without touching the draw flow.
// Reuses the exact same audio player and share/export studio as the draw page.
//
// Zero extra JSON requests on initial load: `/data/ghazals/<n>.json` is fetched
// lazily only when the reader opens «ساخت تصویر فال».

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawResponse } from '../corpus/types';
import { assertDrawResponse } from '../corpus/validate';
import {
  AudioElement,
  AudioPlayButton,
  AudioPlayerBar,
  useGhazalAudio,
} from './audio-player.tsx';
import ShareSheet from './share-sheet.tsx';

export interface GhazalToolsProps {
  base: string;
  ghazalNumber: number;
}

export default function GhazalTools({ base, ghazalNumber }: GhazalToolsProps) {
  const audio = useGhazalAudio(ghazalNumber, base);
  const [record, setRecord] = useState<DrawResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);

  // Sync open player bar state onto the page shell so bottom padding reserves
  // space above the fixed player without inline styles.
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>('.ghazal-page');
    if (!shell) return;
    shell.setAttribute('data-player', audio.open ? 'open' : 'closed');
    return () => {
      shell.removeAttribute('data-player');
    };
  }, [audio.open]);

  const openShare = useCallback(async () => {
    if (record) {
      setLoadError(false);
      setSharing(true);
      return;
    }
    if (loading) return;
    setLoading(true);
    setLoadError(false);
    try {
      const url = `${base.replace(/\/$/, '')}/data/ghazals/${ghazalNumber}.json`;
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const validated = assertDrawResponse(await response.json());
      setRecord(validated);
      setSharing(true);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [base, ghazalNumber, loading, record]);

  const closeShare = useCallback(() => {
    setSharing(false);
    window.requestAnimationFrame(() =>
      shareButtonRef.current?.focus({ preventScroll: true }),
    );
  }, []);

  return (
    <div className="ghazal-tools">
      <AudioElement audio={audio} />
      <div className="ghazal-tools__actions">
        <AudioPlayButton audio={audio} disabled={false} />
        <button
          ref={shareButtonRef}
          type="button"
          className="ghazal-tools__btn ghazal-tools__btn--primary"
          disabled={loading}
          aria-busy={loading ? 'true' : undefined}
          onClick={() => void openShare()}
        >
          <svg
            viewBox="0 0 20 20"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M4 13.5v1.75A1.75 1.75 0 0 0 5.75 17h8.5A1.75 1.75 0 0 0 16 15.25V13.5M10 3v9.25M6.5 6.5 10 3l3.5 3.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{loading ? 'در حال آماده‌سازی…' : 'ساخت تصویر فال'}</span>
        </button>
        <a className="ghazal-tools__btn ghazal-tools__btn--quiet" href="/">
          گرفتن فال حافظ
        </a>
      </div>
      {loadError ? (
        <p className="ghazal-tools__error" role="alert">
          بارگذاری اطلاعات غزل برای ساخت تصویر انجام نشد. دوباره بکوشید.
        </p>
      ) : null}
      <AudioPlayerBar audio={audio} />
      {record ? (
        <ShareSheet
          open={sharing}
          record={record}
          base={base}
          onClose={closeShare}
        />
      ) : null}
    </div>
  );
}
