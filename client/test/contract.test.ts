// The contract suite — U8's verified fake (PLAN § 4, "Verified fake").
//
// One suite, `runContract`, executed twice: once against the fixtures adapter
// the app ships, once against the HTTP adapter pointed at a local mock server
// that serves those same fixtures in the plan's wire shape. If the fake and the
// real wire ever disagree, one of the two runs fails here.
//
// What every adapter must satisfy:
//
// - the plan's response shape: `schema: 1`, a non-empty `corpus`, a ghazal with
//   a positive integer number, a non-empty metre, **paired** non-empty couplets,
//   edition + url attribution, and a `faal` whose `text` is present and whose
//   `reviewed` is a real ISO date (R6);
// - `exclude` is never returned — 40 draws in a row;
// - every canonical failure is a `CorpusError` with that `code`, never a bare
//   `Error`, and its `message` is diagnostic only;
// - a pre-aborted and an in-flight abort both reject instead of hanging.
//
// The HTTP run adds the wire-only obligations: `Retry-After` (seconds, HTTP-date
// and absent → 1.5 s) surfaces as `retryAfterMs`, and a draw past the adapter's
// deadline is `unavailable`. The fixtures adapter has no header and no deadline,
// so those `it`s are registered only for the adapter that has them.
//
// Runs under Vitest (`npm run test:contract`), Node environment: the mock
// server is in-process on a free port, and no browser is involved.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import snapshot from '../src/fixtures/corpus.json';
import { fixturesCorpus } from '../src/corpus/fixtures';
import { createHttpCorpus, type HttpCorpusOptions } from '../src/corpus/http';
import {
  CorpusError,
  type Corpus,
  type CorpusErrorCode,
  type DrawResponse,
} from '../src/corpus/types';
import { mockState, startMockApi } from './support/mock-api.mjs';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXCLUDED = 7;
const DRAWS = 40;

type FaultKind = CorpusErrorCode;

interface FaultState {
  fail: string;
  failLeft: number;
  delayMs: number;
  retryAfter: number | string | null;
}

interface MockApi {
  origin: string;
  state: FaultState;
  close(): Promise<void>;
}

/** What `runContract` needs from an adapter, without knowing its transport. */
export interface ContractAdapter {
  label: string;
  corpus: Corpus;
  /** A draw that rejects with `kind`; the adapter is healthy again afterwards. */
  faults: Record<FaultKind, () => Promise<unknown>>;
  /** A 429 carrying each `Retry-After` form (HTTP only). */
  retryAfter?: (form: 'seconds' | 'date' | 'absent') => Promise<unknown>;
  /** A draw that outlives the adapter's deadline (HTTP only). */
  timeout?: () => Promise<unknown>;
  /** A draw held open long enough for the caller to abort it. */
  slow?: (signal: AbortSignal) => Promise<unknown>;
}

function expectShape(draw: DrawResponse): void {
  expect(draw.schema).toBe(1);
  expect(typeof draw.corpus).toBe('string');
  expect(draw.corpus.length).toBeGreaterThan(0);

  expect(Number.isInteger(draw.ghazal.number)).toBe(true);
  expect(draw.ghazal.number).toBeGreaterThan(0);
  expect(typeof draw.ghazal.metre).toBe('string');
  expect(draw.ghazal.metre.length).toBeGreaterThan(0);

  expect(Array.isArray(draw.ghazal.couplets)).toBe(true);
  expect(draw.ghazal.couplets.length).toBeGreaterThan(0);
  for (const couplet of draw.ghazal.couplets) {
    expect(typeof couplet.first).toBe('string');
    expect(typeof couplet.second).toBe('string');
    expect(couplet.first.trim().length).toBeGreaterThan(0);
    expect(couplet.second.trim().length).toBeGreaterThan(0);
  }

  expect(typeof draw.ghazal.attribution.edition).toBe('string');
  expect(draw.ghazal.attribution.edition.length).toBeGreaterThan(0);
  expect(draw.ghazal.attribution.url).toMatch(/^https?:\/\//);

  expect(['recovered', 'authored']).toContain(draw.faal.source);
  expect(draw.faal.text.trim().length).toBeGreaterThan(0);
  expect(draw.faal.reviewed).toMatch(ISO_DATE);
  expect(Number.isNaN(Date.parse(`${draw.faal.reviewed}T00:00:00Z`))).toBe(false);
}

/** The rejection as a `CorpusError`, failing loudly on a bare `Error` or a resolve. */
async function errorOf(run: Promise<unknown>): Promise<CorpusError> {
  try {
    await run;
  } catch (reason) {
    expect(reason, 'a canonical failure is a CorpusError, never a bare Error').toBeInstanceOf(
      CorpusError,
    );
    return reason as CorpusError;
  }
  throw new Error('the draw resolved where it had to fail');
}

/** Reject with a test-visible failure when `promise` has not settled in `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`still pending after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const FAULTS: FaultKind[] = ['no_ghazal', 'rate_limited', 'unavailable', 'contract'];

/**
 * Register the shared contract against one adapter. Called twice from this
 * file; anything transport-specific arrives through the adapter's own hooks.
 */
export function runContract(adapter: ContractAdapter): void {
  describe(`contract: ${adapter.label}`, () => {
    it('answers the plan’s shape, with paired couplets and an ISO reviewed date', async () => {
      expectShape(await adapter.corpus.draw());
    });

    it('carries schema 1 and a reviewed date on every draw (R6)', async () => {
      for (let index = 0; index < 20; index += 1) {
        const draw = await adapter.corpus.draw();
        expect(draw.schema).toBe(1);
        expect(draw.faal.reviewed).toMatch(ISO_DATE);
      }
    });

    it(`never returns the excluded number over ${DRAWS} draws`, async () => {
      const numbers = new Set<number>();
      for (let index = 0; index < DRAWS; index += 1) {
        const draw = await adapter.corpus.draw({ exclude: EXCLUDED });
        expect(draw.ghazal.number, `draw ${index + 1} honoured exclude`).not.toBe(EXCLUDED);
        numbers.add(draw.ghazal.number);
      }
      // A pool of one would satisfy "never the excluded number" by repeating
      // itself; the contract is a draw over more than one record.
      expect(numbers.size, 'the draw varies').toBeGreaterThan(1);
    });

    for (const kind of FAULTS) {
      it(`maps ${kind} to CorpusError('${kind}'), never a bare Error`, async () => {
        const error = await errorOf(adapter.faults[kind]());
        expect(error).toBeInstanceOf(CorpusError);
        expect(error.code).toBe(kind);
        expect(error.name).toBe('CorpusError');
        // Diagnostic only: the UI owns the Persian sentence, so the detail must
        // never be the rendered copy and must never be empty either.
        expect(error.message.length).toBeGreaterThan(0);
      });
    }

    it('rejects a pre-aborted draw instead of resolving', async () => {
      const controller = new AbortController();
      controller.abort();
      const error = await errorOf(adapter.corpus.draw({ signal: controller.signal }));
      expect(error.code).toBe('no_ghazal');
    });

    it('rejects an in-flight abort instead of hanging', async () => {
      const controller = new AbortController();
      const pending = adapter.slow
        ? adapter.slow(controller.signal)
        : adapter.corpus.draw({ signal: controller.signal });
      // A transport that can hold a draw open gets one turn for the fetch to be
      // in flight; the fixtures adapter decides on the microtask after the
      // abort, so it is aborted synchronously.
      if (adapter.slow) await new Promise((resolve) => setTimeout(resolve, 50));
      controller.abort();
      const error = await errorOf(within(pending, 2_000));
      expect(error.code).toBe('no_ghazal');
    });

    if (adapter.retryAfter) {
      const retryAfter = adapter.retryAfter;
      it('surfaces Retry-After as retryAfterMs (seconds, HTTP-date, absent → 1500)', async () => {
        const seconds = await errorOf(retryAfter('seconds'));
        expect(seconds.code).toBe('rate_limited');
        expect(seconds.retryAfterMs).toBe(2_000);

        const date = await errorOf(retryAfter('date'));
        expect(date.code).toBe('rate_limited');
        expect(date.retryAfterMs, 'an HTTP-date becomes the wait it asks for').toBeGreaterThan(
          3_000,
        );
        expect(date.retryAfterMs).toBeLessThanOrEqual(5_000);

        const absent = await errorOf(retryAfter('absent'));
        expect(absent.code).toBe('rate_limited');
        expect(absent.retryAfterMs, 'the plan’s 1.5 s default').toBe(1_500);
      });
    }

    if (adapter.timeout) {
      const timeout = adapter.timeout;
      it('maps a draw past its deadline to unavailable', async () => {
        const error = await errorOf(within(timeout(), 3_000));
        expect(error.code).toBe('unavailable');
        expect(error.retryAfterMs).toBeUndefined();
      });
    }
  });
}

// --- the fixture run -------------------------------------------------------

/** A real fixture record with the publication gate removed (R6). */
function unreviewedPayload(): unknown {
  const record = (snapshot as { records: { ghazal: unknown; faal: Record<string, unknown> }[] })
    .records[0];
  const { reviewed: _reviewed, ...faal } = record.faal;
  return {
    schema: 1,
    corpus: '2026-12-19',
    ghazal: record.ghazal,
    faal,
  };
}

/**
 * Run `draw` with the documented `window.__faalDraw` seam installed for that one
 * call (see src/corpus/fixtures.ts). The seam is the fixtures adapter's own
 * failure path, so this exercises its `CorpusError` mapping, not a parallel one.
 */
async function withSeamReply<T>(reply: unknown, run: () => Promise<T>): Promise<T> {
  const host = globalThis as unknown as { window?: unknown };
  const previous = host.window;
  host.window = { __faalDraw: () => reply };
  try {
    return await run();
  } finally {
    if (previous === undefined) delete host.window;
    else host.window = previous;
  }
}

const fixturesAdapter: ContractAdapter = {
  label: 'fixtures',
  corpus: fixturesCorpus,
  faults: {
    no_ghazal: () => withSeamReply({ fail: 'no_ghazal' }, () => fixturesCorpus.draw()),
    rate_limited: () =>
      withSeamReply({ fail: 'rate_limited', retryAfterMs: 2_000 }, () => fixturesCorpus.draw()),
    unavailable: () => withSeamReply({ fail: 'unavailable' }, () => fixturesCorpus.draw()),
    contract: () => withSeamReply({ ok: unreviewedPayload() }, () => fixturesCorpus.draw()),
  },
};

runContract(fixturesAdapter);

// --- the HTTP run, against the mock server --------------------------------

let api: MockApi;

// The adapter resolves its origin at call time, so these holders can be filled
// in beforeAll once the mock has a free port.
const httpOptions: HttpCorpusOptions = { origin: '' };
const deadlineOptions: HttpCorpusOptions = { origin: '', timeoutMs: 300 };

const httpCorpus = createHttpCorpus(httpOptions);
const deadlineCorpus = createHttpCorpus(deadlineOptions);

const HEALTHY = { fail: 'none', failLeft: Infinity, delayMs: 0, retryAfter: null };

/** Set a fault, draw once, then put the mock back to healthy. */
async function withFault<T>(
  patch: Partial<FaultState>,
  run: () => Promise<T>,
): Promise<T> {
  Object.assign(api.state, HEALTHY, patch);
  try {
    return await run();
  } finally {
    Object.assign(api.state, HEALTHY);
  }
}

const httpAdapter: ContractAdapter = {
  label: 'http',
  corpus: httpCorpus,
  faults: {
    no_ghazal: () => withFault({ fail: 'no_ghazal' }, () => httpCorpus.draw()),
    rate_limited: () =>
      withFault({ fail: 'rate_limited', retryAfter: 2 }, () => httpCorpus.draw()),
    unavailable: () => withFault({ fail: 'unavailable' }, () => httpCorpus.draw()),
    contract: () => withFault({ fail: 'contract' }, () => httpCorpus.draw()),
  },
  retryAfter: (form) =>
    withFault(
      {
        fail: 'rate_limited',
        retryAfter:
          form === 'seconds'
            ? 2
            : form === 'date'
              ? new Date(Date.now() + 5_000).toUTCString()
              : null,
      },
      () => httpCorpus.draw(),
    ),
  timeout: () => withFault({ fail: 'timeout', delayMs: 1_500 }, () => deadlineCorpus.draw()),
  slow: (signal) =>
    withFault({ delayMs: 1_500 }, () => httpCorpus.draw({ signal })),
};

runContract(httpAdapter);

// --- the real service, when make verify-server hands over its origin -------

// `FAAL_API_ORIGIN` is exported by `make verify-server` only: it starts the
// production callable (`uv run uvicorn server.app:app`) on an ephemeral port
// with the committed corpus and runs `npm run test:contract:service`. The full
// `runContract` needs fault control the real service does not expose, so this
// third run holds the obligations a healthy server must meet: the plan's shape,
// schema + reviewed date on every draw, `exclude` never returned, and the wire
// headers. Without the env the run is absent, exactly as before U1.

const serviceOrigin = process.env.FAAL_API_ORIGIN;

if (serviceOrigin) {
  const service = createHttpCorpus({ origin: serviceOrigin });

  describe('contract: the real service', () => {
    it('answers the plan’s shape, with paired couplets and an ISO reviewed date', async () => {
      expectShape(await service.draw());
    });

    it('carries schema 1 and a reviewed date on every draw', async () => {
      for (let index = 0; index < 20; index += 1) {
        const draw = await service.draw();
        expect(draw.schema).toBe(1);
        expect(draw.faal.reviewed).toMatch(ISO_DATE);
      }
    });

    it(`never returns the excluded number over ${DRAWS} draws`, async () => {
      const numbers = new Set<number>();
      for (let index = 0; index < DRAWS; index += 1) {
        const draw = await service.draw({ exclude: EXCLUDED });
        expect(draw.ghazal.number, `draw ${index + 1} honoured exclude`).not.toBe(EXCLUDED);
        numbers.add(draw.ghazal.number);
      }
      expect(numbers.size, 'the draw varies').toBeGreaterThan(1);
    });

    it('answers 200 application/json with no-store', async () => {
      const response = await fetch(`${serviceOrigin}/api/v1/draw?exclude=${EXCLUDED}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type') ?? '').toContain('application/json');
      expect(response.headers.get('Cache-Control') ?? '').toContain('no-store');
      const body = (await response.json()) as DrawResponse;
      expectShape(body);
      expect(body.ghazal.number).not.toBe(EXCLUDED);
    });
  });
}

beforeAll(async () => {
  api = await startMockApi({ state: mockState() });
  httpOptions.origin = api.origin;
  deadlineOptions.origin = api.origin;
});

afterAll(async () => {
  await api?.close();
});

// --- the fake itself ------------------------------------------------------

describe('the mock speaks the plan’s wire', () => {
  it('answers 200 with no-store and never the excluded number', async () => {
    for (let index = 0; index < 10; index += 1) {
      const response = await fetch(`${api.origin}/api/v1/draw?exclude=${EXCLUDED}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toContain('no-store');
      const body = (await response.json()) as DrawResponse;
      expectShape(body);
      expect(body.ghazal.number).not.toBe(EXCLUDED);
    }
  });
});
