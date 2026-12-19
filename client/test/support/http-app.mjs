// One origin for the HTTP e2e: the app built with `PUBLIC_CORPUS=http` at
// `/app/`, the repo's root assets at `/` (fonts, favicon), and the mock corpus
// API at `/api/v1/draw` — the same origin the browser sees, because the plan's
// `connect-src 'self'` forbids anything else.
//
// This mirrors `scripts/preview.py` in the two ways that matter to a browser
// test: the URL space (`/app` redirects, a missing `/app/_astro/...` is a real
// 404) and the production CSP, minus `upgrade-insecure-requests`/HSTS because
// this is plain HTTP on localhost. It is test support, Node-only, no
// dependency, and it is never deployed.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDrawHandler, mockState } from './mock-api.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = resolve(HERE, '../../..'); // repo root (client/test/support -> repo)

const CSP =
  "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
  "img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self'; " +
  "connect-src 'self'; manifest-src 'self'";

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

function contentType(path) {
  return CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/** Join `rel` under `root`, refusing anything that escapes it. */
function resolveIn(root, rel) {
  const candidate = resolve(root, `.${rel}`);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  return candidate;
}

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

/**
 * Serve an app build at `/app/` and the mock API beside it.
 * `dist` is the `--outDir` of a `PUBLIC_CORPUS=http` build.
 */
export function startHttpApp({ dist, host = '127.0.0.1', port = 0, state, root = REPO } = {}) {
  if (!dist) throw new Error('startHttpApp needs the built app directory');
  const mock = state ?? mockState();
  const api = createDrawHandler(mock);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`);

    if (api(req, res, url)) return;

    if (url.pathname === '/app') {
      send(res, 301, { Location: `/app/${url.search}`, 'Content-Type': 'text/plain; charset=utf-8' }, '');
      return;
    }

    const underApp = url.pathname.startsWith('/app/');
    const base = underApp ? dist : root;
    const rel = underApp ? url.pathname.slice('/app'.length) : url.pathname;

    let target = resolveIn(base, decodeURIComponent(rel));
    if (target && url.pathname.endsWith('/')) target = join(target, 'index.html');

    if (!target) {
      send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }, '404 not found\n');
      return;
    }

    let body;
    try {
      body = await readFile(target);
    } catch {
      send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }, '404 not found\n');
      return;
    }

    const type = contentType(target);
    const cache = type.startsWith('text/html')
      ? 'no-cache'
      : underApp && url.pathname.includes('/_astro/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';
    send(res, 200, { 'Content-Type': type, 'Cache-Control': cache }, body);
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
          api.close();
          server.closeAllConnections?.();
          server.close(() => resolveClose());
        });
      resolveStart({ origin: `http://${host}:${bound}`, port: bound, state: mock, api, close });
    });
  });
}
