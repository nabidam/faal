// The documented e2e seam for the share composer — U6/Studio test surface.
//
//   list()                                         → runtime template options (index.json)
//   render({ templateId?, record, mode?, slideIndex? }) → PNG base64 + layout measurements
//   renderAll({ templateId?, record, mode? })      → all generated Story slides
//   download({ templateId?, record, mode?, slideIndex? }) → real object-URL download

import { assertDrawResponse } from '../corpus/validate';
import { downloadCard, downloadCards, renderCard, renderSlides, type CardImage } from './render';
import {
  loadTemplate,
  loadTemplates,
  toOptions,
  type ShareMode,
  type TemplateOption,
} from './templates';

export interface ShareSeamOptions {
  templateId?: string;
  mode?: ShareMode;
  slideIndex?: number;
  /** A DrawResponse-shaped record; validated before it is painted. */
  record?: unknown;
}

export interface ShareSeamCard {
  templateId: string;
  mode: ShareMode;
  slideIndex: number;
  slideCount: number;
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
  mode: ShareMode;
  slideCount: number;
  fileName: string;
  width: number;
  height: number;
}

export interface ShareSeam {
  list(): Promise<TemplateOption[]>;
  render(options?: ShareSeamOptions): Promise<ShareSeamCard>;
  renderAll(options?: ShareSeamOptions): Promise<ShareSeamCard[]>;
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

async function serialize(card: CardImage): Promise<ShareSeamCard> {
  return {
    templateId: card.templateId,
    mode: card.mode,
    slideIndex: card.slideIndex,
    slideCount: card.slideCount,
    fileName: card.fileName,
    width: card.width,
    height: card.height,
    field: card.field,
    rects: card.rects,
    fonts: card.fonts,
    sizes: card.sizes,
    png: await toBase64(card.blob),
  };
}

async function resolveInput(base: string, options: ShareSeamOptions) {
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
  const mode: ShareMode = options.mode ?? 'both';
  return { record, template, mode };
}

/** Install `window.__faalShare`. Idempotent; nothing is fetched here. */
export function installShareSeam(base: string): ShareSeam {
  const seam: ShareSeam = {
    async list() {
      const list = await loadTemplates({ base });
      return toOptions(base, list, document.baseURI);
    },
    async render(options = {}) {
      const { record, template, mode } = await resolveInput(base, options);
      const card = await renderCard(record, template, {
        base,
        mode,
        slideIndex: options.slideIndex,
      });
      return serialize(card);
    },
    async renderAll(options = {}) {
      const { record, template, mode } = await resolveInput(base, options);
      const cards = await renderSlides(record, template, { base, mode });
      return Promise.all(cards.map(serialize));
    },
    async download(options = {}) {
      const { record, template, mode } = await resolveInput(base, options);
      if (options.slideIndex !== undefined) {
        const card = await renderCard(record, template, {
          base,
          mode,
          slideIndex: options.slideIndex,
        });
        downloadCard(card);
        return {
          templateId: card.templateId,
          mode: card.mode,
          slideCount: card.slideCount,
          fileName: card.fileName,
          width: card.width,
          height: card.height,
        };
      }
      const cards = await renderSlides(record, template, { base, mode });
      downloadCards(cards);
      const first = cards[0];
      return {
        templateId: first.templateId,
        mode: first.mode,
        slideCount: first.slideCount,
        fileName: first.fileName,
        width: first.width,
        height: first.height,
      };
    },
  };

  (window as Window & { __faalShare?: ShareSeam }).__faalShare = seam;
  return seam;
}
