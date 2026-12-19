// The corpus boundary's wire contract — specs/001-client/PLAN.md § 4.
//
// One shape travels from every adapter (`fixtures.ts` today, `http.ts` in U8)
// to the UI. Nothing here knows where the record came from: the adapter either
// returns a `DrawResponse` that satisfies the contract or throws a
// `CorpusError` with a canonical `code`. Codes are the UI's switch; the
// diagnostic message is never rendered (CONVENTIONS.md § Error style).

export interface Couplet {
  first: string;
  second: string;
}

export interface GhazalAttribution {
  edition: string;
  url: string;
}

export interface Ghazal {
  /** Identity of the poem, and what `exclude` names. Never a route. */
  number: number;
  /** Often null: «غزل شمارهٔ ۱۲» is rendered from `number`. */
  title: string | null;
  metre: string;
  /** Never empty — an empty ghazal is a contract violation, not a blank page. */
  couplets: Couplet[];
  attribution: GhazalAttribution;
}

/** `recovered` is the historical layer; `authored` a text written for the app. */
export type FaalSource = 'recovered' | 'authored';

export interface Faal {
  text: string;
  source: FaalSource;
  /** ISO date. The publication gate: absent or malformed means no draw. */
  reviewed: string;
}

export interface DrawResponse {
  schema: 1;
  /** Snapshot date of the corpus the record came from, ISO. */
  corpus: string;
  ghazal: Ghazal;
  faal: Faal;
}

export type CorpusErrorCode = 'no_ghazal' | 'rate_limited' | 'unavailable' | 'contract';

export class CorpusError extends Error {
  readonly code: CorpusErrorCode;

  constructor(code: CorpusErrorCode, detail: string) {
    super(detail);
    this.name = 'CorpusError';
    this.code = code;
  }
}

export interface Corpus {
  draw(signal?: AbortSignal): Promise<DrawResponse>;
}
