// HTTP adapter — the same `Corpus` seam over the plan's wire contract.
//
// PLAN § 4 (External system — corpus API): one endpoint, no auth, no cookies,
// **same origin** (`connect-src 'self'`), `GET /api/v1/draw?exclude=12`,
// `200 application/json` with `Cache-Control: no-store`. The endpoint is
// derived from `location.origin` at call time, so the app never hardcodes a
// host and a cross-origin backend stays out of this cycle.
//
// The adapter owns the wire's failure grammar and nothing else:
//
// | status / event          | code           | `retryAfterMs`              |
// | ----------------------- | -------------- | --------------------------- |
// | 404                     | `no_ghazal`    | —                           |
// | 429                     | `rate_limited` | `Retry-After`, else 1500 ms |
// | 503                     | `unavailable`  | —                           |
// | any other status        | `unavailable`  | —                           |
// | network failure/timed out | `unavailable` | — (8 s deadline)            |
// | caller aborted          | `no_ghazal`    | —                           |
// | 200 that fails `validate` | `contract`   | —                           |
//
// The server's `{"error":{"code","message"}}` body is diagnostic only: the
// status is authoritative, `message` is never read and never rendered, and the
// Persian sentence stays in the island (CONVENTIONS.md § Error style).
//
// `Retry-After` accepts both forms RFC 9110 defines — delay-seconds and an
// HTTP-date — and a date in the past clamps to 0. The adapter does **not**
// sleep: the island's retry policy owns the wait, reading `retryAfterMs` off
// the thrown error, so the two adapters behave identically there.
//
// Timeout and cancellation share one internal `AbortController`: the caller's
// `signal` is chained **into** it (never replaced, never aborted by us), and
// the 8 s timer aborts only this request. Both the timer and the listener are
// cleared on settle, so a resolved draw leaves nothing behind.

import {
  CorpusError,
  type Corpus,
  type CorpusErrorCode,
  type DrawOptions,
  type DrawResponse,
} from './types';
import { assertDrawResponse } from './validate';

/** The plan's path, relative to `location.origin`. */
export const DRAW_PATH = '/api/v1/draw';

/** The plan's deadline; a slower draw is `unavailable`, not a spinner forever. */
export const DRAW_TIMEOUT_MS = 8_000;

/** The plan's default when a 429 carried no usable `Retry-After`. */
const ABSENT_RETRY_MS = 1_500;

export interface HttpCorpusOptions {
  /**
   * Origin the API is reached on. The app omits it, so the endpoint follows
   * `location.origin` (same origin, `connect-src 'self'`); the contract suite
   * passes its mock server's origin because Node has no `location`.
   */
  origin?: string;
  /** The draw's deadline. 8 s in the app; tests use a shorter one. */
  timeoutMs?: number;
}

function aborted(): never {
  throw new CorpusError('no_ghazal', 'the draw was aborted before a result');
}

function originOf(options: HttpCorpusOptions): string {
  const origin =
    options.origin ??
    (typeof location === 'undefined' ? undefined : location.origin);
  if (!origin) {
    throw new CorpusError('unavailable', 'the corpus API has no origin to reach');
  }
  return origin;
}

function endpoint(options: HttpCorpusOptions, exclude: number | undefined): string {
  const origin = originOf(options);
  const url = new URL(DRAW_PATH, origin.endsWith('/') ? origin : `${origin}/`);
  if (exclude !== undefined) url.searchParams.set('exclude', String(exclude));
  return url.toString();
}

/** `Retry-After` as milliseconds, or `undefined` when the header is unusable. */
export function parseRetryAfter(header: string | null, now = Date.now()): number | undefined {
  const value = header?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1_000;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/** The canonical code for a non-2xx answer; the body never decides it. */
function codeForStatus(status: number): CorpusErrorCode {
  if (status === 404) return 'no_ghazal';
  if (status === 429) return 'rate_limited';
  // 503 and every status the plan does not name: the calm unavailable path.
  return 'unavailable';
}

function failure(response: Response): CorpusError {
  const code = codeForStatus(response.status);
  // The server's `message` is never rendered and never thrown as-is.
  return new CorpusError(code, `the corpus API answered ${response.status}`, {
    retryAfterMs:
      code === 'rate_limited'
        ? parseRetryAfter(response.headers.get('Retry-After')) ?? ABSENT_RETRY_MS
        : undefined,
  });
}

async function request(options: HttpCorpusOptions, draw: DrawOptions): Promise<DrawResponse> {
  const { exclude, signal } = draw;
  if (signal?.aborted) aborted();

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DRAW_TIMEOUT_MS);

  const forward = () => controller.abort();
  signal?.addEventListener('abort', forward, { once: true });

  try {
    const response = await fetch(endpoint(options, exclude), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      // The wire says `Cache-Control: no-store`; asking the fetch layer for the
      // same makes the request bypass any cache instead of trusting it to
      // honour the response header.
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    });

    if (!response.ok) throw failure(response);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new CorpusError('contract', 'the draw payload is not JSON');
    }
    if (signal?.aborted) aborted();
    // The shared gate, exactly as the fixtures adapter reads it (R6).
    return assertDrawResponse(body);
  } catch (reason) {
    if (reason instanceof CorpusError) throw reason;
    if (timedOut) throw new CorpusError('unavailable', 'the draw timed out');
    if (signal?.aborted) aborted();
    throw new CorpusError('unavailable', 'the draw request failed');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
}

/**
 * One adapter over one origin. `createHttpCorpus()` with no options is what the
 * app uses; the options exist for the contract suite's mock server.
 */
export function createHttpCorpus(options: HttpCorpusOptions = {}): Corpus {
  return {
    draw(drawOptions: DrawOptions = {}): Promise<DrawResponse> {
      return request(options, drawOptions);
    },
  };
}

/** The app's adapter: same origin, resolved at call time. */
export const httpCorpus: Corpus = createHttpCorpus();
