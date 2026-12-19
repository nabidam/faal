// Fixtures adapter — the `Corpus` seam served from the generated snapshot.
//
// `client/src/fixtures/corpus.json` is written by `make app-fixtures` from
// data/ (see scripts/app_fixtures.py) and is the only corpus the client ever
// ships: the divan itself is never bundled (R17). A draw is uniform over the
// records and deliberately URL-less — there is no per-ghazal address to share
// or to crawl (R7, R14).
//
// The contract checks the plan treats as hard failures live in `validate.ts`
// (shared with `http.ts` in U8). Wrong or missing `schema`, empty `couplets`,
// missing `faal.text`, or `faal.reviewed` absent / not ISO aborts the draw with
// `code: 'contract'` instead of painting a partial page.
//
// `exclude` (R5) is the seam «فال دوباره» uses: the pool is filtered before the
// uniform pick, so the same number can never come back and the draw stays
// uniform over the remaining records. If the filter leaves nothing (a corpus of
// one, asked to exclude it) that is `no_ghazal`, not a repeat.
//
// `signal` is honoured at entry and after the pick: a draw aborted before it has
// a result rejects with `CorpusError('no_ghazal')`. The island drops that
// rejection on the floor — its `AbortController` says the reader asked for a
// newer draw, so the abort is not an error state and nothing is announced.
//
// --- test seam -----------------------------------------------------------
// `window.__faalDraw` is a documented e2e seam, installed by an init script
// before hydration (see client/test/draw.spec.ts). It lets a test force the
// paths a fixture corpus cannot produce — a rejection, a contract violation, a
// slow draw — without a second adapter or a URL flag. The seam answers with:
//
//   { ok: payload }                    → validated exactly like a real record
//   { fail: code, retryAfterMs? }      → become a real `CorpusError`
//   undefined                          → fall through to the real fixtures draw
//
// A draw also carries the island's own 8 s deadline, so a seam that never
// settles reaches the calm `unavailable` surface instead of pinning the
// ritual. `window.__faalDeadlineMs` (a positive number) is the documented
// override that lets an e2e reach that path without sleeping eight seconds.
//
// A visitor with devtools could equally replace `fetch`; the seam adds no
// capability the boundary did not already expose, and it is read at draw time
// and never stored.

import snapshot from '../fixtures/corpus.json';
import {
  CorpusError,
  type Corpus,
  type CorpusErrorCode,
  type DrawOptions,
  type DrawResponse,
} from './types';
import { assertDrawResponse, isRecord } from './validate';

interface FixtureFile {
  schema: unknown;
  corpus: unknown;
  records: unknown;
}

const file = snapshot as FixtureFile;

const CODES: readonly CorpusErrorCode[] = ['no_ghazal', 'rate_limited', 'unavailable', 'contract'];

/** What the seam may answer; `undefined` means "use the real snapshot". */
export type DrawSeamReply =
  | { ok: unknown }
  | { fail: CorpusErrorCode; retryAfterMs?: number }
  | undefined;

export type DrawSeam = (options: DrawOptions) => DrawSeamReply | Promise<DrawSeamReply>;

function records(): Record<string, unknown>[] {
  if (!Array.isArray(file.records)) {
    throw new CorpusError('contract', 'fixtures hold no records');
  }
  if (file.records.length === 0) {
    throw new CorpusError('no_ghazal', 'no fixture record to draw from');
  }
  return file.records.map((entry) => {
    if (!isRecord(entry)) {
      throw new CorpusError('contract', 'a fixture record is not an object');
    }
    return entry;
  });
}

function aborted(): never {
  throw new CorpusError('no_ghazal', 'the draw was aborted before a result');
}

/** The record's number, read defensively so a malformed record cannot throw
 *  here — it fails in the validator with the right code instead. */
function numberOf(record: Record<string, unknown>): unknown {
  return isRecord(record.ghazal) ? record.ghazal.number : undefined;
}

function seam(): DrawSeam | undefined {
  if (typeof window === 'undefined') return undefined;
  const candidate = (window as Window & { __faalDraw?: unknown }).__faalDraw;
  return typeof candidate === 'function' ? (candidate as DrawSeam) : undefined;
}

function failReply(reply: Record<string, unknown>): never {
  const code = reply.fail;
  if (!CODES.includes(code as CorpusErrorCode)) {
    throw new CorpusError('contract', 'the test seam injected an unknown code');
  }
  throw new CorpusError(code as CorpusErrorCode, 'injected by the test seam', {
    retryAfterMs: typeof reply.retryAfterMs === 'number' ? reply.retryAfterMs : undefined,
  });
}

/** Settle with the seam's answer, or reject as soon as the caller aborts. */
function raced<T>(value: T | Promise<T>, signal?: AbortSignal): Promise<T> {
  const promise = Promise.resolve(value);
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new CorpusError('no_ghazal', 'aborted'));
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(new CorpusError('no_ghazal', 'the draw was aborted before a result'));
    signal.addEventListener('abort', cancel, { once: true });
    promise.then(
      (result) => {
        signal.removeEventListener('abort', cancel);
        resolve(result);
      },
      (reason: unknown) => {
        signal.removeEventListener('abort', cancel);
        reject(reason);
      },
    );
  });
}

export const fixturesCorpus: Corpus = {
  async draw(options: DrawOptions = {}): Promise<DrawResponse> {
    const { exclude, signal } = options;
    if (signal?.aborted) aborted();

    const injected = seam();
    if (injected) {
      const reply = await raced(injected(options), signal);
      if (signal?.aborted) aborted();
      if (reply !== undefined) {
        if (!isRecord(reply)) {
          throw new CorpusError('contract', 'the test seam replied with no envelope');
        }
        if ('fail' in reply) failReply(reply);
        return assertDrawResponse(reply.ok);
      }
    }

    const pool = records();
    const candidates =
      exclude === undefined ? pool : pool.filter((record) => numberOf(record) !== exclude);
    if (candidates.length === 0) {
      throw new CorpusError('no_ghazal', 'every record is excluded');
    }
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const response = assertDrawResponse({
      schema: file.schema,
      corpus: file.corpus,
      ghazal: picked.ghazal,
      faal: picked.faal,
    });

    // One turn of the event loop, so an abort issued by a caller that aborted
    // synchronously after asking for the draw is still honoured.
    await Promise.resolve();
    if (signal?.aborted) aborted();
    return response;
  },
};
