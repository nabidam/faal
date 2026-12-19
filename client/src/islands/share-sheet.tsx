// The share sheet — U7 (PLAN § 4 Screen D; R15, R16; client/DESIGN.md
// § Share sheet).
//
// A native `<dialog>` opened with `showModal()`: the rest of the page is inert,
// the dialog is labelled by its own heading, Escape closes it, and focus
// returns to «ساخت تصویر». The one thing the platform does not do is wrap Tab
// at the ends — a modal dialog still hands Tab past its last control to the
// browser chrome — so the keydown below closes that loop itself, which is also
// what makes "focus is contained" an assertion instead of a hope.
//
// The card is real from the first paint. The preview is the compositor's own
// PNG (`renderCard`, U6) at the chosen template, handed to `<img>` as a data:
// URL: the production CSP is `img-src 'self' data:`, so a blob: URL would be a
// `securitypolicyviolation` and a failing test. The record is the one the page
// drew; no template id exists in this file and nothing is fetched until the
// sheet is opened for the first time (R2's spirit, R11's rule).
//
// States (Screen D):
//
// - `fonts` — `document.fonts.ready` has not resolved, so the renderer cannot
//   guarantee a card without a fallback face: no preview is drawn yet and
//   «ذخیرهٔ تصویر» is disabled.
// - `rendering` — a card is being composed. The previous one stays on screen,
//   the radios stay live, nothing is disabled and there is no spinner over the
//   preview: a template change is answered by a different card, not by a wait.
// - `ready` — the preview is the chosen template's card.
// - `done` — one short `role="status"` line, no toast and no focus movement.
// - `failed` — one Persian sentence and «تلاش دوباره», with the preview kept.
//
// The save runs through the documented seam `window.__faalShare.download`
// (client/src/share/seam.ts) when the page installed it, so an e2e can stage a
// failed save by replacing that one method; without a seam the same modules are
// called directly. One download path either way.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DrawResponse } from '../corpus/types';
import { downloadCard, renderCard } from '../share/render';
import {
  loadTemplate,
  loadTemplates,
  toOptions,
  type ShareTemplate,
  type TemplateOption,
} from '../share/templates';

const TITLE_ID = 'share-sheet-title';
const CLOSE_LABEL = 'بستن';
const SAVE_LABEL = 'ذخیرهٔ تصویر';
const RETRY_LABEL = 'تلاش دوباره';
const LEGEND = 'قالب';
const SAVED_TEXT = 'تصویر ذخیره شد';
const FAILED_TEXT = 'تصویر ذخیره نشد. دوباره بکوشید.';
const PENDING_TEXT = 'کارت آماده می‌شود…';
const PREVIEW_ALT = 'پیش‌نمایش کارت';
const REJECTED_TEXT = 'یک قالب خوانده نشد و در فهرست نیست.';
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function faDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

/** `done` is a confirmation, not a state the reader has to dismiss. */
const DONE_MS = 2_500;

type Failure = 'load' | 'render' | 'save';

/** Screen D's preview states, on `data-preview` for the sheet and the e2e. */
type PreviewState = 'fonts' | 'rendering' | 'ready' | 'failed';

/** `a[href], button, input, …` — the dialog's own sequential focus order. */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function tabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  );
}

/** A Blob as a `data:` URL — the only image the CSP lets this sheet show. */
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
  download?: (options: { templateId: string; record: DrawResponse }) => Promise<unknown>;
}

/**
 * Save the card for one template. The seam is read at call time and never
 * stored, exactly like `window.__faalDraw`: it is what the page already uses
 * to take a real download, so a staged failure there is the product's own
 * failure path rather than a mock of it.
 */
async function saveCard(
  record: DrawResponse,
  templateId: string,
  base: string,
): Promise<void> {
  const seam = (window as Window & { __faalShare?: ShareSeamLike }).__faalShare;
  if (seam && typeof seam.download === 'function') {
    await seam.download({ templateId, record });
    return;
  }
  const template = await loadTemplate({ base, id: templateId });
  downloadCard(await renderCard(record, template, { base }));
}

export interface ShareSheetProps {
  /** Whether the sheet is open; the parent owns it so the opener stays mounted. */
  open: boolean;
  /** The record the page drew — the card is this ghazal and its فال. */
  record: DrawResponse;
  /** The app's base, e.g. `/app/` — the island's own prop. */
  base: string;
  onClose: () => void;
}

export default function ShareSheet({ open, record, base, onClose }: ShareSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const doneTimer = useRef<number | null>(null);
  const savingRef = useRef(false);
  /** Monotonic ticket: only the newest composition may paint the preview. */
  const ticketRef = useRef(0);

  const [templates, setTemplates] = useState<ShareTemplate[] | null>(null);
  const [rejected, setRejected] = useState<{ id: string; reason: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Bumped by «تلاش دوباره» — re-runs the load or the composition. */
  const [attempt, setAttempt] = useState(0);

  const options = useMemo<TemplateOption[]>(() => {
    if (!templates || typeof document === 'undefined') return [];
    return toOptions(base, { templates, rejected }, document.baseURI);
  }, [templates, rejected, base]);

  /** Focus the chosen template's radio, falling back to the group's first. */
  const focusFirst = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    const checked = dialog.querySelector<HTMLInputElement>('input[name="template"]:checked');
    const first = checked ?? dialog.querySelector<HTMLInputElement>('input[name="template"]');
    (first ?? tabbables(dialog)[0])?.focus();
  }, []);

  // Templates are runtime data (R11): fetched on the first open, kept for the
  // rest of the page's life, and never imported. A failed index leaves the
  // sheet open with its sentence and «تلاش دوباره».
  useEffect(() => {
    if (!open || templates !== null) return;
    let cancelled = false;
    void loadTemplates({ base })
      .then((list) => {
        if (cancelled) return;
        // An empty result is **not** a load: keeping `templates` null is what
        // lets «تلاش دوباره» (and a close/reopen) run this effect again. Storing
        // `[]` here left the sheet stuck in `rendering` with no sentence —
        // `retry` bumped `attempt` into an effect that early-returned.
        setTemplates(list.templates.length > 0 ? list.templates : null);
        // A manifest that did not validate is dropped by `loadTemplates`; the
        // chooser still shows the rest, and this one quiet note is what keeps
        // the failure from vanishing (R11: one bad file must not empty or
        // silently shrink the list).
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

  // The `fonts` state: the renderer's own gate is its per-face `load()`, which
  // fails hard rather than drawing a fallback; this is the earlier, coarser
  // answer the sheet shows while the document's faces are still arriving. Once
  // resolved it stays resolved for the page's life.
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

  // The live preview: the compositor's card for the chosen template, painted
  // whenever the sheet opens and whenever a radio changes. `rendering` never
  // disables anything and never covers the old card — the reader can pick
  // another template while this one is still being drawn.
  useEffect(() => {
    if (!open || !fontsReady) return;
    const template = templates?.find((entry) => entry.id === selected);
    if (!template) return;
    const ticket = ++ticketRef.current;
    setRendering(true);
    void (async () => {
      try {
        const card = await renderCard(record, template, { base });
        const src = await toDataUrl(card.blob);
        if (ticket !== ticketRef.current) return;
        setPreview(src);
        setFailure((current) => (current === 'render' ? null : current));
      } catch {
        if (ticket === ticketRef.current) setFailure('render');
      } finally {
        if (ticket === ticketRef.current) setRendering(false);
      }
    })();
  }, [open, fontsReady, templates, selected, record, base, attempt]);

  // `showModal()` is the focus trap and the inert background; Escape is the
  // browser's own cancel → close, and both paths land in `onDialogClose`.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        const active = document.activeElement;
        openerRef.current = active instanceof HTMLElement ? active : null;
        dialog.showModal();
      }
      // The radios are the sheet's first choice; before they have arrived the
      // dialog itself holds focus, and the effect below hands it on.
      if (dialog.querySelector('input[name="template"]')) focusFirst();
      else dialog.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, focusFirst]);

  // Templates land a tick after the first open: give the radio focus the
  // moment it exists, unless the reader has already moved focus themselves.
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
    // Returning focus is the contract (R15/R16). Native `close()` already does
    // it, synchronously, and the `close` event arrives a task later — so a
    // blind `opener.focus()` here can land *after* the reader has already moved
    // on (Tab past the opener; the sheet then swallows their next Space), which
    // is the one failure mode a focus restore must not have. Focus the opener
    // only when focus was actually lost: the close button, or a previous node
    // the opener's re-render replaced, both leave `body` or the dialog itself.
    const active = document.activeElement;
    const lost = !active || active === document.body || active === dialogRef.current;
    if (lost && opener && opener.isConnected) opener.focus();
  }, [onClose]);

  // Tab must not walk out of a modal sheet into the browser chrome.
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

  const save = useCallback(async () => {
    if (savingRef.current || !selected) return;
    savingRef.current = true;
    setSaving(true);
    setSaved(false);
    setFailure((current) => (current === 'save' ? null : current));
    try {
      await saveCard(record, selected, base);
      setSaved(true);
      if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
      doneTimer.current = window.setTimeout(() => setSaved(false), DONE_MS);
    } catch {
      // One sentence and a retry; the preview is untouched.
      setFailure('save');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [record, selected, base]);

  const retry = useCallback(() => {
    if (failure === 'save') {
      void save();
      return;
    }
    setFailure(null);
    setAttempt((count) => count + 1);
  }, [failure, save]);

  const choose = useCallback((id: string) => {
    setSelected(id);
    setSaved(false);
    setFailure((current) => (current === 'save' ? null : current));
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
      : saved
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
      onClose={onDialogClose}
      onKeyDown={onKeyDown}
    >
      <header className="sheet__head">
        <h2 className="sheet__title" id={TITLE_ID}>
          ساخت تصویر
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
        <fieldset className="sheet__templates">
          <legend className="sheet__legend">{LEGEND}</legend>
          <div className="sheet__options">
            {options.map((option) => (
              <label className="sheet__option" key={option.id}>
                <span className="sheet__choice">
                  <input
                    type="radio"
                    name="template"
                    value={option.id}
                    checked={selected === option.id}
                    onChange={() => choose(option.id)}
                  />
                  <span className="sheet__name">{option.label}</span>
                </span>
                <span className="sheet__thumb">
                  <img
                    src={option.previewUrl}
                    alt=""
                    width={360}
                    height={640}
                    loading="lazy"
                  />
                  <span className="sheet__check" aria-hidden="true">
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path
                        d="M5 12.5 9.5 17 19 7.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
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

      <footer className="sheet__foot">
        <button
          type="button"
          className="sheet__save"
          disabled={!fontsReady || !selected || preview === null}
          aria-disabled={saving ? 'true' : undefined}
          onClick={() => void save()}
        >
          {SAVE_LABEL}
        </button>
        {/* `done` is announced politely and never takes focus: `status` is the
            live region, and it is always here so the text is a change, not an
            insert. */}
        <p className="sheet__note" role="status" aria-live="polite">
          {saved ? SAVED_TEXT : ''}
        </p>
        {failure ? (
          <div className="sheet__failure">
            <p className="sheet__error" role="alert">
              {FAILED_TEXT}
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
