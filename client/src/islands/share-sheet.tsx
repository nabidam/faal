// The Hafez Fortune Social Sharing Studio — Screen D (PLAN § 4; R15, R16).
//
// A native `<dialog>` opened with `showModal()`: the rest of the page is inert,
// the dialog is labelled by its heading, Escape closes it, and focus returns to
// «اشتراک‌گذاری». Tab wraps inside the modal loop so keyboard focus never escapes
// to browser chrome.
//
// Every template and content mode exports EXACTLY ONE crisp 1080×1920 PNG.
// The preview is always that exact rendered PNG (`data:` URL, CSP-safe), so
// preview and export are byte-identical.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DrawResponse } from '../corpus/types';
import {
  canNativeShareFiles,
  downloadCard,
  openCard,
  renderCard,
  saveNeedsShareSheet,
  shareCardsNative,
  type CardImage,
} from '../share/render';
import {
  loadTemplate,
  loadTemplates,
  toOptions,
  type ShareMode,
  type ShareTemplate,
  type TemplateOption,
} from '../share/templates';

const TITLE_ID = 'share-sheet-title';
const CLOSE_LABEL = 'بستن';
const SAVE_LABEL = 'ذخیرهٔ تصویر';
const SHARE_NATIVE_LABEL = 'اشتراک‌گذاری';
const RETRY_LABEL = 'تلاش دوباره';
const LEGEND_TEMPLATE = 'قالب';
const LEGEND_MODE = 'محتوا';
const SAVED_TEXT = 'تصویر ذخیره شد';
const SHARED_TEXT = 'تصویر به اشتراک گذاشته شد';
const FAILED_TEXT = 'تصویر ذخیره نشد. دوباره بکوشید.';
const SHARE_FAILED_TEXT = 'اشتراک‌گذاری انجام نشد. تصویر را ذخیره کنید.';
const OPENED_TEXT = 'تصویر در برگهٔ تازه باز شد. برای ذخیره، آن را نگه دارید.';
const PENDING_TEXT = 'در حال آماده‌سازی…';
const PREVIEW_ALT = 'پیش‌نمایش کارت';
const REJECTED_TEXT = 'یک قالب خوانده نشد و در فهرست نیست.';
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

const MODES: readonly { value: ShareMode; label: string }[] = [
  { value: 'poetry', label: 'فقط شعر' },
  { value: 'both', label: 'شعر و تعبیر' },
  { value: 'faal', label: 'فقط تعبیر' },
];

function faDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

const DONE_MS = 2_500;

type Failure = 'load' | 'render' | 'save' | 'share';
type PreviewState = 'fonts' | 'rendering' | 'ready' | 'failed';

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function tabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  );
}

/** A Blob as a `data:` URL — the only image source the CSP allows here. */
function toDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result ?? '')));
    reader.addEventListener('error', () => {
      reject(reader.error ?? new Error('the card preview could not be read'));
    });
    reader.readAsDataURL(blob);
  });
}

interface ShareSeamLike {
  download?: (options: {
    templateId: string;
    record: DrawResponse;
    mode?: ShareMode;
  }) => Promise<unknown>;
}

async function saveCard(
  record: DrawResponse,
  templateId: string,
  base: string,
  mode: ShareMode,
  renderedCard: CardImage | null,
): Promise<void> {
  const seam = (window as Window & { __faalShare?: ShareSeamLike }).__faalShare;
  if (seam && typeof seam.download === 'function') {
    await seam.download({ templateId, record, mode });
    return;
  }
  const card =
    renderedCard && renderedCard.templateId === templateId && renderedCard.mode === mode
      ? renderedCard
      : await renderCard(record, await loadTemplate({ base, id: templateId }), { base, mode });
  downloadCard(card);
}

export interface ShareSheetProps {
  open: boolean;
  record: DrawResponse;
  base: string;
  onClose: () => void;
}

export default function ShareSheet({ open, record, base, onClose }: ShareSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const doneTimer = useRef<number | null>(null);
  const savingRef = useRef(false);
  const ticketRef = useRef(0);

  const [templates, setTemplates] = useState<ShareTemplate[] | null>(null);
  const [rejected, setRejected] = useState<{ id: string; reason: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<ShareMode>('both');
  const [card, setCard] = useState<CardImage | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (open) setCanNativeShare(canNativeShareFiles());
  }, [open]);

  const options = useMemo<TemplateOption[]>(() => {
    if (!templates || typeof document === 'undefined') return [];
    return toOptions(base, { templates, rejected }, document.baseURI);
  }, [templates, rejected, base]);

  const focusFirst = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    const checked = dialog.querySelector<HTMLInputElement>('input[name="template"]:checked');
    const first = checked ?? dialog.querySelector<HTMLInputElement>('input[name="template"]');
    (first ?? tabbables(dialog)[0])?.focus();
  }, []);

  // Runtime manifest loading (R11): fetched on first open, kept in memory.
  useEffect(() => {
    if (!open || templates !== null) return;
    let cancelled = false;
    void loadTemplates({ base })
      .then((list) => {
        if (cancelled) return;
        setTemplates(list.templates.length > 0 ? list.templates : null);
        setRejected(list.rejected);
        setSelected(list.templates[0]?.id ?? '');
        setFailure(list.templates.length === 0 ? 'load' : null);
      })
      .catch(() => {
        if (!cancelled) setFailure('load');
      });
    return () => {
      cancelled = true;
    };
  }, [open, templates, base, attempt]);

  // Wait for document fonts before rendering previews or enabling save.
  useEffect(() => {
    if (!open || fontsReady) return;
    let cancelled = false;
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    const ready: Promise<unknown> = fonts ? fonts.ready : Promise.resolve();
    void ready.then(
      () => {
        if (!cancelled) setFontsReady(true);
      },
      () => {
        if (!cancelled) setFontsReady(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, fontsReady]);

  // Render live 1080×1920 PNG preview whenever template, mode, or record changes.
  useEffect(() => {
    if (!open || !fontsReady) return;
    const template = templates?.find((entry) => entry.id === selected);
    if (!template) return;
    const ticket = ++ticketRef.current;
    setRendering(true);
    void (async () => {
      try {
        const rendered = await renderCard(record, template, { base, mode });
        const url = await toDataUrl(rendered.blob);
        if (ticket !== ticketRef.current) return;
        setCard(rendered);
        setPreview(url);
        setFailure((current) => (current === 'render' ? null : current));
      } catch {
        if (ticket === ticketRef.current) setFailure('render');
      } finally {
        if (ticket === ticketRef.current) setRendering(false);
      }
    })();
  }, [open, fontsReady, templates, selected, mode, record, base, attempt]);

  // Modal lifecycle & Escape handling.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        const active = document.activeElement;
        openerRef.current = active instanceof HTMLElement ? active : null;
        dialog.showModal();
      }
      if (dialog.querySelector('input[name="template"]')) focusFirst();
      else dialog.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, focusFirst]);

  useEffect(() => {
    if (!open || !templates) return;
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    const active = document.activeElement;
    if (active === dialog || active === document.body || !dialog.contains(active)) {
      focusFirst();
    }
  }, [open, templates, focusFirst]);

  const onDialogClose = useCallback(() => {
    const opener = openerRef.current;
    onClose();
    const active = document.activeElement;
    const lost = !active || active === document.body || active === dialogRef.current;
    if (lost && opener && opener.isConnected) opener.focus();
  }, [onClose]);

  const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const order = tabbables(dialog);
    if (order.length === 0) return;
    const first = order[0];
    const last = order[order.length - 1];
    const active = document.activeElement;
    if (!dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    }
  }, []);

  useEffect(
    () => () => {
      if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
    },
    [],
  );

  const flashStatus = useCallback((text: string) => {
    setStatusMessage(text);
    if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
    doneTimer.current = window.setTimeout(() => setStatusMessage(''), DONE_MS);
  }, []);

  const save = useCallback(async () => {
    if (savingRef.current || !selected) return;
    savingRef.current = true;
    setSaving(true);
    setStatusMessage('');
    setFailure((current) => (current === 'save' || current === 'share' ? null : current));

    // iOS and embedded webviews silently drop `<a download>` on blob: URLs
    // (see saveNeedsShareSheet). Hand the PNG to the system instead of
    // claiming a save the browser never performed.
    const rendered = card && card.templateId === selected && card.mode === mode ? card : null;
    if (rendered && saveNeedsShareSheet()) {
      if (canNativeShare) {
        try {
          const outcome = await shareCardsNative(
            [rendered],
            `فال حافظ — غزل شمارهٔ ${faDigits(record.ghazal.number)}`,
          );
          if (outcome === 'shared') flashStatus(SHARED_TEXT);
        } catch {
          if (openCard(rendered)) flashStatus(OPENED_TEXT);
          else setFailure('share');
        } finally {
          savingRef.current = false;
          setSaving(false);
        }
        return;
      }
      if (openCard(rendered)) {
        flashStatus(OPENED_TEXT);
        savingRef.current = false;
        setSaving(false);
        return;
      }
    }

    try {
      await saveCard(record, selected, base, mode, card);
      flashStatus(SAVED_TEXT);
    } catch {
      setFailure('save');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [record, selected, base, mode, card, canNativeShare, flashStatus]);

  const shareNative = useCallback(async () => {
    if (savingRef.current || !card) return;
    savingRef.current = true;
    setSaving(true);
    setStatusMessage('');
    setFailure((current) => (current === 'save' || current === 'share' ? null : current));
    try {
      const outcome = await shareCardsNative(
        [card],
        `فال حافظ — غزل شمارهٔ ${faDigits(record.ghazal.number)}`,
      );
      if (outcome === 'shared') flashStatus(SHARED_TEXT);
    } catch {
      setFailure('share');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [card, record.ghazal.number, flashStatus]);

  const retry = useCallback(() => {
    if (failure === 'save') {
      void save();
      return;
    }
    if (failure === 'share') {
      void shareNative();
      return;
    }
    setFailure(null);
    setAttempt((count) => count + 1);
  }, [failure, save, shareNative]);

  const chooseTemplate = useCallback((id: string) => {
    setSelected(id);
    setStatusMessage('');
    setFailure((current) => (current === 'save' || current === 'share' ? null : current));
  }, []);

  const chooseMode = useCallback((next: ShareMode) => {
    setMode(next);
    setStatusMessage('');
    setFailure((current) => (current === 'save' || current === 'share' ? null : current));
  }, []);

  const previewState: PreviewState = !fontsReady
    ? 'fonts'
    : failure === 'render' || failure === 'load'
      ? 'failed'
      : rendering || preview === null
        ? 'rendering'
        : 'ready';

  const state = failure
    ? 'failed'
    : saving
      ? 'saving'
      : statusMessage !== ''
        ? 'done'
        : previewState === 'fonts'
          ? 'fonts'
          : previewState === 'rendering'
            ? 'rendering'
            : 'ready';

  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby={TITLE_ID}
      tabIndex={-1}
      data-state={state}
      data-mode={mode}
      onClose={onDialogClose}
      onKeyDown={onKeyDown}
    >
      <header className="sheet__head">
        <h2 className="sheet__title" id={TITLE_ID}>
          اشتراک‌گذاری
        </h2>
        <button
          type="button"
          className="sheet__close"
          aria-label={CLOSE_LABEL}
          onClick={() => dialogRef.current?.close()}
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
      </header>

      <div className="sheet__body">
        <div className="sheet__stage">
          <div
            className="sheet__preview"
            data-preview={previewState}
            aria-busy={
              previewState === 'fonts' || previewState === 'rendering' ? 'true' : 'false'
            }
          >
            {preview ? (
              <img
                className="sheet__card"
                src={preview}
                alt={PREVIEW_ALT}
                width={1080}
                height={1920}
              />
            ) : (
              <p className="sheet__pending">{PENDING_TEXT}</p>
            )}
          </div>
        </div>

        <div className="sheet__controls">
          <fieldset className="sheet__modes">
            <legend className="sheet__legend">{LEGEND_MODE}</legend>
            <div className="sheet__mode-list">
              {MODES.map((entry) => (
                <label className="sheet__mode" key={entry.value}>
                  <input
                    type="radio"
                    name="mode"
                    value={entry.value}
                    checked={mode === entry.value}
                    onChange={() => chooseMode(entry.value)}
                  />
                  <span className="sheet__mode-label">{entry.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="sheet__templates">
            <legend className="sheet__legend">{LEGEND_TEMPLATE}</legend>
            <div className="sheet__options">
              {options.map((option) => (
                <label className="sheet__option" key={option.id}>
                  <span className="sheet__thumb">
                    <img
                      src={option.previewUrl}
                      alt=""
                      width={180}
                      height={320}
                      loading="lazy"
                    />
                    <span className="sheet__check" aria-hidden="true">
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        <path
                          d="M5 12.5 9.5 17 19 7.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </span>
                  <span className="sheet__choice">
                    <input
                      type="radio"
                      name="template"
                      value={option.id}
                      checked={selected === option.id}
                      onChange={() => chooseTemplate(option.id)}
                    />
                    <span className="sheet__name">{option.label}</span>
                  </span>
                </label>
              ))}
            </div>
            {rejected.length > 0 ? (
              <p className="sheet__rejected">
                {rejected.length === 1
                  ? REJECTED_TEXT
                  : `${faDigits(rejected.length)} قالب خوانده نشدند و در فهرست نیستند.`}
              </p>
            ) : null}
          </fieldset>
        </div>
      </div>

      <footer className="sheet__foot">
        <div className="sheet__actions">
          <button
            type="button"
            className="sheet__save"
            disabled={!fontsReady || !selected || preview === null}
            aria-disabled={saving ? 'true' : undefined}
            onClick={() => void save()}
          >
            {SAVE_LABEL}
          </button>
          {canNativeShare ? (
            <button
              type="button"
              className="sheet__share"
              disabled={!fontsReady || !selected || preview === null}
              onClick={() => void shareNative()}
            >
              {SHARE_NATIVE_LABEL}
            </button>
          ) : null}
        </div>
        <p className="sheet__note" role="status" aria-live="polite">
          {statusMessage}
        </p>
        {failure ? (
          <div className="sheet__failure">
            <p className="sheet__error" role="alert">
              {failure === 'share' ? SHARE_FAILED_TEXT : FAILED_TEXT}
            </p>
            <button type="button" className="sheet__retry" onClick={retry}>
              {RETRY_LABEL}
            </button>
          </div>
        ) : null}
      </footer>
    </dialog>
  );
}
