// Mock corpus API — the verified fake's server half (PLAN § 4, U8).
//
// It serves `client/src/fixtures/corpus.json` in exactly the plan's wire shape
// (`{schema, corpus, ghazal, faal}`), on `GET /api/v1/draw`, with
// `Cache-Control: no-store`, and it honours `?exclude=` by removing that
// number from the pool before it picks — so the contract suite can hold the
// HTTP adapter to the same rules as the fixtures adapter.
//
// Faults are switched by state, not by a second endpoint: the suite (and the
// HTTP e2e) run their server in-process and flip `state.fail` between
// requests. `fail` accepts the plan's canonical codes plus `timeout`, which
// holds the response longer than the adapter's deadline:
//
//   none | no_ghazal | rate_limited | unavailable | contract | timeout
//
// `failLeft` says how many requests the fault covers (`Infinity` for all), so
// "fail once, then succeed" is one state change. `retryAfter` is the
// `Retry-After` value: a number of seconds, an HTTP-date string, or `null` for
// the header's absence.
//
// Deliberately Node-only: `node:http`, no framework, no dependency, no
// third-party host. This file is test support and is never part of the app.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DRAW_PATH = '/api/v1/draw';

/** `client/src/fixtures/corpus.json`, read once per server. */
export function loadFixtures(path) {
  const source =
    path ?? fileURLToPath(new URL('../../src/fixtures/corpus.json', import.meta.url));
  return JSON.parse(readFileSync(source, 'utf8'));
}

/** The mutable knobs a test flips between requests. */
export function mockState(overrides = {}) {
  return {
    fail: 'none',
    failLeft: Infinity,
    delayMs: 0,
    retryAfter: null,
    ...overrides,
  };
}

const ERROR_STATUS = {
  no_ghazal: 404,
  rate_limited: 429,
  unavailable: 503,
};

const ERROR_MESSAGE = {
  no_ghazal: 'the mock holds no other ghazal',
  rate_limited: 'the mock is rate limiting this client',
  unavailable: 'the mock is unavailable',
};

/** One record as the wire carries it; `reviewed: false` drops the gate field. */
function payloadOf(file, record, { reviewed = true } = {}) {
  const faal = record.faal;
  return {
    schema: file.schema,
    corpus: file.corpus,
    ghazal: record.ghazal,
    faal: reviewed ? faal : { text: faal.text, source: faal.source },
  };
}

function numberOf(record) {
  return record?.ghazal?.number;
}

function sendJson(res, status, body, extra = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(payload);
}

/** The happy path: a record that is not `exclude`, or `no_ghazal` if none is left. */
function sendDraw(res, url, fixtures) {
  const exclude = url.searchParams.get('exclude');
  const candidates =
    exclude === null
      ? fixtures.records
      : fixtures.records.filter((entry) => numberOf(entry) !== Number(exclude));

  if (candidates.length === 0) {
    sendJson(res, 404, { error: { code: 'no_ghazal', message: ERROR_MESSAGE.no_ghazal } });
    return;
  }

  const record = candidates[Math.floor(Math.random() * candidates.length)];
  sendJson(res, 200, payloadOf(fixtures, record));
}

/**
 * A handler for `GET /api/v1/draw`. Returns `false` for any other path so a
 * caller can mount it beside a static file server on the same origin.
 */
export function createDrawHandler(state = mockState(), fixtures = loadFixtures()) {
  const timers = new Set();

  const handler = (req, res, url) => {
    if (url.pathname !== DRAW_PATH) return false;
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: { code: 'unavailable', message: 'GET only' } });
      return true;
    }

    const fail = state.fail === 'none' || state.failLeft <= 0 ? 'none' : state.fail;
    if (fail !== 'none' && Number.isFinite(state.failLeft)) state.failLeft -= 1;

    const delay = state.delayMs > 0 ? state.delayMs : fail === 'timeout' ? 30_000 : 0;

    const settle = () => {
      if (res.writableEnded || res.destroyed) return;

      if (fail === 'contract') {
        // A real record with `faal.reviewed` removed: the gate must stop it.
        sendJson(res, 200, payloadOf(fixtures, fixtures.records[0], { reviewed: false }));
        return;
      }

      const status = ERROR_STATUS[fail];
      if (status) {
        const headers =
          fail === 'rate_limited' && state.retryAfter !== null
            ? { 'Retry-After': String(state.retryAfter) }
            : {};
        sendJson(res, status, { error: { code: fail, message: ERROR_MESSAGE[fail] } }, headers);
        return;
      }

      sendDraw(res, url, fixtures);
    };

    if (delay > 0) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        settle();
      }, delay);
      timers.add(timer);
      return true;
    }

    settle();
    return true;
  };

  /** Stop any response still held open (a timeout or a slow draw). */
  handler.close = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };

  return handler;
}

/**
 * Start the mock on its own origin (the contract suite's HTTP target).
 * Port 0 picks a free port; `close()` is safe to call twice.
 */
export function startMockApi({ host = '127.0.0.1', port = 0, state, fixtures } = {}) {
  const mock = state ?? mockState();
  const handler = createDrawHandler(mock, fixtures);

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`);
    if (handler(req, res, url)) return;
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 not found\n');
  });

  return new Promise((resolveStart, rejectStart) => {
    server.once('error', rejectStart);
    server.listen(port, host, () => {
      server.off('error', rejectStart);
      const { port: bound } = server.address();
      let closed = false;
      const close = () =>
        new Promise((resolveClose) => {
          if (closed) return resolveClose();
          closed = true;
          handler.close();
          server.closeAllConnections?.();
          server.close(() => resolveClose());
        });
      resolveStart({
        origin: `http://${host}:${bound}`,
        port: bound,
        state: mock,
        handler,
        server,
        close,
      });
    });
  });
}
