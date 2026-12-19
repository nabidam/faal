// The documented e2e seam for the share composer — U6's test surface.
//
// Same pattern as `window.__faalDraw` (client/src/corpus/fixtures.ts): a global
// installed by the page before the test drives it, read at call time, never
// stored, and no capability the page does not already have. It exists because
// U7 owns the sheet: there is no dialog, no radio and no button to press yet,
// and the card still has to be assertable end to end — bytes, dimensions, the
// numbers the layout produced.
//
// It is also what a preview or an export tool drives, so it stays small:
//
//   list()                       → the runtime template options (index.json)
//   render({ templateId?, record })   → the PNG as base64 + measurements
//   download({ templateId?, record }) → the real object-URL download
//
// `record` is a `DrawResponse` (the same wire shape the draw delivers); it is
// validated by the shared contract gate, so the seam cannot paint half a page.
// With no `templateId`, the first template in index.json is used — the same
// default the chooser will show selected.
//
// Bytes cross the evaluate boundary as base64: a Blob is not structured-
// cloneable out of a page, and the test wants the file itself, not a screenshot.

import { assertDrawResponse } from '../corpus/validate';
import { downloadCard, renderCard, type CardImage } from './render';
import { loadTemplate, loadTemplates, toOptions, type TemplateOption } from './templates';

export interface ShareSeamOptions {
  templateId?: string;
  /** A DrawResponse-shaped record; validated before it is painted. */
  record?: unknown;
}

export interface ShareSeamCard {
  templateId: string;
  fileName: string;
  width: number;
  height: number;
  field: CardImage['field'];
  rects: CardImage['rects'];
  fonts: string[];
  sizes: CardImage['sizes'];
  /** The PNG itself, base64 (no data: prefix). */
  png: string;
}

export interface ShareSeamDownload {
  templateId: string;
  fileName: string;
  width: number;
  height: number;
}

export interface ShareSeam {
  list(): Promise<TemplateOption[]>;
  render(options?: ShareSeamOptions): Promise<ShareSeamCard>;
  download(options?: ShareSeamOptions): Promise<ShareSeamDownload>;
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunk = 0x8000;
  let binary = '';
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

async function compose(
  base: string,
  options: ShareSeamOptions,
): Promise<{ card: CardImage; templateId: string }> {
  if (options.record === undefined) {
    throw new Error('the share seam needs a record');
  }
  const record = assertDrawResponse(options.record);
  let id = options.templateId;
  if (!id) {
    const list = await loadTemplates({ base });
    const first = list.templates[0];
    if (!first) throw new Error('no template is published');
    id = first.id;
  }
  const template = await loadTemplate({ base, id });
  const card = await renderCard(record, template, { base });
  return { card, templateId: template.id };
}

/** Install `window.__faalShare`. Idempotent; nothing is fetched here. */
export function installShareSeam(base: string): ShareSeam {
  const seam: ShareSeam = {
    async list() {
      const list = await loadTemplates({ base });
      return toOptions(base, list, document.baseURI);
    },
    async render(options = {}) {
      const { card, templateId } = await compose(base, options);
      return {
        templateId,
        fileName: card.fileName,
        width: card.width,
        height: card.height,
        field: card.field,
        rects: card.rects,
        fonts: card.fonts,
        sizes: card.sizes,
        png: await toBase64(card.blob),
      };
    },
    async download(options = {}) {
      const { card, templateId } = await compose(base, options);
      downloadCard(card);
      return {
        templateId,
        fileName: card.fileName,
        width: card.width,
        height: card.height,
      };
    },
  };

  (window as Window & { __faalShare?: ShareSeam }).__faalShare = seam;
  return seam;
}
