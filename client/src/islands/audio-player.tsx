// Ghazal audio player: quiet icon-only trigger on the manuscript foot, and a
// music-player bar docked at the bottom of the viewport while active.
//
// Zero bytes are fetched until the reader taps Play (`preload="none"`, no
// autoplay). Dynamic seek fill moves strictly through a CSSOM custom property
// (`--seek-pct`) so no inline `style` attribute is ever emitted (production CSP
// is `style-src 'self'`).
//
// Behavior:
// - By default the bottom bar is hidden and an icon-only Play button sits in
//   the foot beside «تعبیر فال».
// - Pressing Play opens the bottom bar (hiding the foot Play button) and starts
//   playback.
// - Pressing Pause inside the bar pauses in place; Play resumes.
// - Pressing Stop stops playback, resets to 0, hides the bar, and returns the
//   Play button (and keyboard focus) to the foot.
// - Turning to «تعبیر فال» keeps the bar open and playback uninterrupted.
// - Drawing a new ghazal stops playback, resets time, and closes the bar.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react';
import { audioUrlFor, getVoice } from '../audio/voices';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '۰:۰۰';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${faDigits(mins)}:${faDigits(String(secs).padStart(2, '0'))}`;
}

export interface GhazalAudioState {
  audioRef: RefObject<HTMLAudioElement | null>;
  seekRef: RefObject<HTMLInputElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  src: string;
  ghazalNumber: number;
  voiceName: string;
  status: AudioStatus;
  open: boolean;
  currentTime: number;
  duration: number;
  start: () => void;
  togglePlayPause: () => void;
  stop: () => void;
  seek: (seconds: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onWaiting: () => void;
  onCanPlay: () => void;
  onLoadedMetadata: () => void;
  onEnded: () => void;
  onError: () => void;
  onTimeUpdate: () => void;
}

export function useGhazalAudio(
  ghazalNumber: number,
  base: string,
  voiceId?: string,
): GhazalAudioState {
  const voice = getVoice(voiceId);
  const src = audioUrlFor(ghazalNumber, base, voice.id);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const seekRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AudioStatus>('idle');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const syncTrackFill = useCallback((time: number, total: number) => {
    const input = seekRef.current;
    if (!input) return;
    const pct = total > 0 && Number.isFinite(total) ? Math.min(100, Math.max(0, (time / total) * 100)) : 0;
    input.style.setProperty('--seek-pct', `${pct.toFixed(2)}%`);
  }, []);

  useEffect(() => {
    syncTrackFill(currentTime, duration);
  }, [currentTime, duration, open, syncTrackFill]);

  // Reset cleanly whenever a new ghazal is drawn or the voice changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    restoreFocusRef.current = false;
    setOpen(false);
    setStatus('idle');
    setCurrentTime(0);
    setDuration(0);
  }, [src]);

  // Return focus to the foot Play button once it remounts after Stop.
  useEffect(() => {
    if (!open && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  // Stop playback when the page unmounts.
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const beginPlay = useCallback((reloadIfError: boolean) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (reloadIfError) {
      audio.load();
    }
    setStatus('loading');
    void audio.play().catch(() => {
      setStatus('error');
    });
  }, []);

  const start = useCallback(() => {
    setOpen(true);
    beginPlay(status === 'error');
  }, [beginPlay, status]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (status === 'playing' || status === 'loading') {
      audio.pause();
      return;
    }
    beginPlay(status === 'error');
  }, [beginPlay, status]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    restoreFocusRef.current = true;
    setStatus('idle');
    setCurrentTime(0);
    setOpen(false);
  }, []);

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(duration) || duration <= 0) return;
      const clamped = Math.min(duration, Math.max(0, seconds));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration],
  );

  const onPlay = useCallback(() => {
    setStatus('playing');
  }, []);

  const onPause = useCallback(() => {
    setStatus((current) => {
      if (current === 'error') return current;
      const audio = audioRef.current;
      if (audio && !audio.ended) return 'paused';
      return 'idle';
    });
  }, []);

  const onWaiting = useCallback(() => {
    setStatus((current) => (current === 'playing' ? 'loading' : current));
  }, []);

  const onCanPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
    if (!audio.paused && !audio.ended) setStatus('playing');
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    setDuration(audio.duration);
  }, []);

  const onEnded = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = 0;
    setCurrentTime(0);
    setStatus('paused');
  }, []);

  const onError = useCallback(() => {
    setStatus('error');
  }, []);

  const onTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
  }, []);

  return {
    audioRef,
    seekRef,
    triggerRef,
    src,
    ghazalNumber,
    voiceName: voice.name,
    status,
    open,
    currentTime,
    duration,
    start,
    togglePlayPause,
    stop,
    seek,
    onPlay,
    onPause,
    onWaiting,
    onCanPlay,
    onLoadedMetadata,
    onEnded,
    onError,
    onTimeUpdate,
  };
}

function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      className="audio-icon audio-icon--play"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 3.2 L12.5 8 L5 12.8 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PauseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      className="audio-icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5.5 3.5 V12.5 M10.5 3.5 V12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StopIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      className="audio-icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="4"
        y="4"
        width="8"
        height="8"
        rx="1.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AudioPlayButton({
  audio,
  disabled,
}: {
  audio: GhazalAudioState;
  disabled: boolean;
}) {
  if (audio.open) return null;
  return (
    <button
      ref={audio.triggerRef}
      type="button"
      className="page__control page__control--audio"
      aria-label={`پخش صوت غزل با صدای ${audio.voiceName}`}
      aria-disabled={disabled ? 'true' : undefined}
      title={`خوانش: ${audio.voiceName}`}
      onClick={() => {
        if (disabled) return;
        audio.start();
      }}
    >
      <PlayIcon size={15} />
    </button>
  );
}

export function AudioElement({ audio }: { audio: GhazalAudioState }) {
  return (
    <audio
      ref={audio.audioRef}
      src={audio.src}
      preload="none"
      onPlay={audio.onPlay}
      onPause={audio.onPause}
      onWaiting={audio.onWaiting}
      onCanPlay={audio.onCanPlay}
      onLoadedMetadata={audio.onLoadedMetadata}
      onEnded={audio.onEnded}
      onError={audio.onError}
      onTimeUpdate={audio.onTimeUpdate}
    />
  );
}

export function AudioPlayerBar({ audio }: { audio: GhazalAudioState }) {
  if (!audio.open) return null;

  const isPlaying = audio.status === 'playing' || audio.status === 'loading';
  const isError = audio.status === 'error';
  const hasDuration = Number.isFinite(audio.duration) && audio.duration > 0;
  const max = hasDuration ? audio.duration : 100;
  const value = hasDuration ? Math.min(audio.currentTime, audio.duration) : 0;

  const onSeek = (event: ChangeEvent<HTMLInputElement>) => {
    audio.seek(Number(event.currentTarget.value));
  };

  return (
    <aside className="player" role="region" aria-label="پخش‌کنندهٔ صوت">
      <div className="player__inner">
        <div className="player__meta">
          <span className="player__title">غزل شمارهٔ {faDigits(audio.ghazalNumber)}</span>
          <span className="player__voice">خوانش: {audio.voiceName}</span>
        </div>

        <div className="player__row">
          <div className="player__buttons">
            <button
              type="button"
              className="player__btn player__btn--primary"
              aria-label={isPlaying ? 'مکث' : 'پخش'}
              aria-pressed={isPlaying}
              onClick={audio.togglePlayPause}
            >
              {isPlaying ? <PauseIcon size={17} /> : <PlayIcon size={17} />}
            </button>
            <button
              type="button"
              className="player__btn"
              aria-label="توقف"
              onClick={audio.stop}
            >
              <StopIcon size={15} />
            </button>
          </div>

          {isError ? (
            <p className="player__error" role="status">
              صوت این غزل در دسترس نیست.
            </p>
          ) : (
            <div className="player__track">
              <span className="player__time" aria-hidden="true">
                {formatTime(audio.currentTime)}
              </span>
              <input
                ref={audio.seekRef}
                type="range"
                className="player__seek"
                min={0}
                max={max}
                step={0.1}
                value={value}
                disabled={!hasDuration}
                aria-label="پیشرفت پخش"
                aria-valuetext={`${formatTime(audio.currentTime)} از ${formatTime(audio.duration)}`}
                onChange={onSeek}
              />
              <span className="player__time" aria-hidden="true">
                {hasDuration ? formatTime(audio.duration) : '—:—'}
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
