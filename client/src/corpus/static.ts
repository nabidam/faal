// Static corpus adapter — draws from build-time JSON shards under `/data/`.
//
// Zero backend required:
//   GET /data/index.json           → { schema: 1, corpus: ISO, numbers: number[] }
//   GET /data/ghazals/<n>.json     → DrawResponse
//
// The index is fetched once per page life (never persisted in storage or
// cookies) and only after the reader initiates a draw, so `/` first paint stays
// untouched. Each drawn ghazal is validated through `assertDrawResponse` before
// it reaches the UI.

import {
  CorpusError,
  type Corpus,
  type DrawOptions,
  type DrawResponse,
} from './types';
import { assertDrawResponse, isRecord } from './validate';

export const INDEX_PATH = '/data/index.json';
export const GHAZAL_JSON_PREFIX = '/data/ghazals/';
export const STATIC_TIMEOUT_MS = 8_000;

export interface StaticCorpusOptions {
  /** Base path (default `'/'`), joined to `/data/...`. */
  base?: string;
  /** Origin override for tests; omitted in browser (same origin). */
  origin?: string;
  /** Request deadline in milliseconds. */
  timeoutMs?: number;
}

function aborted(): never {
  throw new CorpusError('no_ghazal', 'the draw was aborted before a result');
}

function resolveUrl(options: StaticCorpusOptions, relative: string): string {
  const base = (options.base ?? '/').replace(/\/$/, '');
  const path = `${base}/${relative.replace(/^\//, '')}`;
  const origin =
    options.origin ??
    (typeof location === 'undefined' ? undefined : location.origin);
  if (!origin) return path;
  return new URL(path, origin.endsWith('/') ? origin : `${origin}/`).toString();
}

async function fetchJson(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  if (signal?.aborted) aborted();

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const forward = () => controller.abort();
  signal?.addEventListener('abort', forward, { once: true });

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new CorpusError(
        response.status === 404 ? 'no_ghazal' : 'unavailable',
        `static corpus answered ${response.status} for ${url}`,
      );
    }
    try {
      return await response.json();
    } catch {
      throw new CorpusError('contract', 'static corpus payload is not JSON');
    }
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

function parseIndex(body: unknown): number[] {
  if (!isRecord(body) || body.schema !== 1 || !Array.isArray(body.numbers)) {
    throw new CorpusError('contract', 'static corpus index has an invalid shape');
  }
  const numbers = body.numbers.filter(
    (item): item is number =>
      typeof item === 'number' && Number.isInteger(item) && item > 0,
  );
  if (numbers.length === 0 || numbers.length !== body.numbers.length) {
    throw new CorpusError('contract', 'static corpus index contains invalid numbers');
  }
  return numbers;
}

export function createStaticCorpus(options: StaticCorpusOptions = {}): Corpus {
  const timeoutMs = options.timeoutMs ?? STATIC_TIMEOUT_MS;
  let indexPromise: Promise<number[]> | undefined;

  function loadIndex(signal?: AbortSignal): Promise<number[]> {
    if (!indexPromise) {
      indexPromise = fetchJson(resolveUrl(options, INDEX_PATH), timeoutMs, signal)
        .then(parseIndex)
        .catch((reason) => {
          // A failed load is retryable on the next draw, never cached forever.
          indexPromise = undefined;
          throw reason;
        });
    }
    return indexPromise;
  }

  return {
    async draw(drawOptions: DrawOptions = {}): Promise<DrawResponse> {
      const { exclude, signal } = drawOptions;
      if (signal?.aborted) aborted();

      const numbers = await loadIndex(signal);
      if (signal?.aborted) aborted();

      const pool =
        exclude === undefined ? numbers : numbers.filter((num) => num !== exclude);
      if (pool.length === 0) {
        throw new CorpusError(
          'no_ghazal',
          'the pool holds no ghazal besides the excluded one',
        );
      }

      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const body = await fetchJson(
        resolveUrl(options, `${GHAZAL_JSON_PREFIX}${chosen}.json`),
        timeoutMs,
        signal,
      );
      if (signal?.aborted) aborted();
      return assertDrawResponse(body);
    },
  };
}

/** The app's static shard adapter: same origin, resolved at call time. */
export const staticCorpus: Corpus = createStaticCorpus();
