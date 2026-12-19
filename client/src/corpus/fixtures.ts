// Fixtures adapter — the `Corpus` seam served from the generated snapshot.
//
// `client/src/fixtures/corpus.json` is written by `make app-fixtures` from
// data/ (see scripts/app_fixtures.py) and is the only corpus the client ever
// ships: the divan itself is never bundled (R17). A draw is uniform over the
// records and deliberately URL-less — there is no per-ghazal address to share
// or to crawl (R7, R14).
//
// What this file owns at U1: the contract checks the plan treats as hard
// failures (PLAN § 4). Wrong or missing `schema`, empty `couplets`, missing
// `faal.text`, or `faal.reviewed` absent / not ISO aborts the draw with
// `code: 'contract'` instead of painting a partial page. The retry policy and
// `exclude` belong to the state machine in U5; `http.ts` (U8) reuses
// `assertDrawResponse` so both adapters are held to one reading of the
// contract.

import snapshot from '../fixtures/corpus.json';
import {
  CorpusError,
  type Corpus,
  type Couplet,
  type DrawResponse,
  type Faal,
  type FaalSource,
  type Ghazal,
} from './types';

const SCHEMA = 1;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCES: readonly FaalSource[] = ['recovered', 'authored'];

function violation(detail: string): never {
  throw new CorpusError('contract', detail);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') violation(`${field} is missing`);
  return value;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  // The shape alone accepts a 13th month; a real calendar date does not.
  return !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function coupletsOf(value: unknown): Couplet[] {
  if (!Array.isArray(value) || value.length === 0) violation('ghazal.couplets is empty');
  return value.map((entry) => {
    if (!isRecord(entry)) violation('ghazal.couplets holds a non-object');
    return {
      first: nonEmptyString(entry.first, 'couplet.first'),
      second: nonEmptyString(entry.second, 'couplet.second'),
    };
  });
}

function ghazalOf(value: unknown): Ghazal {
  if (!isRecord(value)) violation('ghazal is missing');
  if (typeof value.number !== 'number' || !Number.isInteger(value.number) || value.number <= 0) {
    violation('ghazal.number is not a positive integer');
  }
  if (value.title !== null && typeof value.title !== 'string') {
    violation('ghazal.title must be a string or null');
  }
  const metre = nonEmptyString(value.metre, 'ghazal.metre');
  const attribution = value.attribution;
  if (!isRecord(attribution)) violation('ghazal.attribution is missing');
  return {
    number: value.number,
    title: value.title,
    metre,
    couplets: coupletsOf(value.couplets),
    attribution: {
      edition: nonEmptyString(attribution.edition, 'attribution.edition'),
      url: nonEmptyString(attribution.url, 'attribution.url'),
    },
  };
}

function faalOf(value: unknown): Faal {
  if (!isRecord(value)) violation('faal is missing');
  const source = value.source;
  if (!SOURCES.includes(source as FaalSource)) violation('faal.source is not recovered|authored');
  if (!isIsoDate(value.reviewed)) violation('faal.reviewed is absent or not an ISO date');
  return {
    text: nonEmptyString(value.text, 'faal.text'),
    source: source as FaalSource,
    reviewed: value.reviewed,
  };
}

/**
 * Read one payload as a `DrawResponse`, or abort with `code: 'contract'`.
 * Anything the page would otherwise have to guess at fails here.
 */
export function assertDrawResponse(value: unknown): DrawResponse {
  if (!isRecord(value)) violation('draw payload is not an object');
  if (value.schema !== SCHEMA) violation(`schema is ${String(value.schema)}, expected ${SCHEMA}`);
  return {
    schema: SCHEMA,
    corpus: nonEmptyString(value.corpus, 'corpus'),
    ghazal: ghazalOf(value.ghazal),
    faal: faalOf(value.faal),
  };
}

interface FixtureFile {
  schema: unknown;
  corpus: unknown;
  records: unknown;
}

const file = snapshot as FixtureFile;

function records(): Record<string, unknown>[] {
  if (!Array.isArray(file.records)) violation('fixtures hold no records');
  if (file.records.length === 0) {
    throw new CorpusError('no_ghazal', 'no fixture record to draw from');
  }
  return file.records.map((entry) => {
    if (!isRecord(entry)) violation('a fixture record is not an object');
    return entry;
  });
}

export const fixturesCorpus: Corpus = {
  async draw(signal?: AbortSignal): Promise<DrawResponse> {
    signal?.throwIfAborted();
    const pool = records();
    const picked = pool[Math.floor(Math.random() * pool.length)];
    return assertDrawResponse({
      schema: file.schema,
      corpus: file.corpus,
      ghazal: picked.ghazal,
      faal: picked.faal,
    });
  },
};
