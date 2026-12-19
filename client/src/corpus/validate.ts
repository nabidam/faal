// The renderer-side contract gate — PLAN § 4 (External system, corpus API) and
// CONVENTIONS.md § Error style.
//
// One validator, one reading of the wire: every adapter (fixtures today, HTTP in
// U8) and the island itself call `assertDrawResponse`, so a payload the page
// would otherwise have to guess at is aborted with `code: 'contract'` instead
// of painting a partial page. Wrong or missing `schema`, empty `couplets`,
// missing `faal.text`, or `faal.reviewed` absent / not ISO are the four hard
// failures the plan names; anything else malformed fails the same way.
//
// This module deliberately has no dependency on the fixtures snapshot or on the
// browser: it is the pure half of the boundary.

import {
  CorpusError,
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

export function isRecord(value: unknown): value is Record<string, unknown> {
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
 * `faal.reviewed` being a real ISO date is the publication gate (R6): an
 * unreviewed pair never reaches the page, and neither does a half record.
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
