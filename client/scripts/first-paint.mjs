#!/usr/bin/env node
// First-paint accounting — the one definition of the sum R1 and R17 are held
// to (PLAN § 7).
//
//   npm run size      → the budget report; fails above the ceilings
//   npm run measure   → Lighthouse, which prints this same number
//
// Serves the built app exactly as the live site would (scripts/preview.py
// --compress: gzip on the text types, the production CSP header), fetches
// `/app/` and every subresource the first paint actually asks for — HTML, CSS,
// JS, the poster, and the font faces the rendered text can reach — and sums
// the bytes as they travel on the wire (gzipped, not the inflated size).
//
// Excluded on purpose: the page still (requested at the tap, R18), the clips
// (R2) and anything the app loads later. Those are not first paint.
//
// Fonts are selected the way a browser selects them: a face counts if its
// `unicode-range` intersects the code points present in the rendered markup.
// A page that gains Latin copy will start counting the Latin subsets by itself.
// Which family and weight an element actually applies is not modelled, so the
// figure errs high: it may count a face whose family the first paint never uses.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const DIST = path.join(ROOT, 'client', 'dist');
export const TOTAL_BUDGET = 400 * 1024;
export const JS_BUDGET = 350 * 1024;
export const KB = 1024;

export function format(bytes) {
  return `${(bytes / KB).toFixed(1)} KB`;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

export function request(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { 'accept-encoding': 'gzip' } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const wire = Buffer.concat(chunks);
        const encoded = (res.headers['content-encoding'] ?? '').includes('gzip');
        resolve({
          status: res.statusCode,
          type: res.headers['content-type'] ?? '',
          // The bytes as they cross the wire: what the budget counts.
          bytes: wire.length,
          body: encoded ? gunzipSync(wire) : wire,
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(10_000, () => req.destroy(new Error(`timeout: ${url}`)));
  });
}

export async function waitFor(origin) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      const res = await request(`${origin}/app/`);
      if (res.status === 200) return;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) throw new Error(`preview did not answer on ${origin}`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

/**
 * Start `scripts/preview.py --compress` on a free port, and hand back the
 * origin plus the way to stop it. Both the budget report and Lighthouse read
 * the same server, so the two numbers are about the same document.
 */
export async function startPreview() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    throw new Error(`${path.relative(ROOT, DIST)}/index.html is missing; run \`npm run build\``);
  }

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    'python3',
    ['scripts/preview.py', '--compress', '--port', String(port)],
    // Quiet: the preview logs every request to stderr, which is noise in
    // `make verify-app`. The buffer is only printed when it never answers.
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'] },
  );

  let stderr = '';
  server.stderr?.on('data', (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-8192);
  });

  const stop = () => {
    if (!server.killed) server.kill('SIGTERM');
  };
  process.on('exit', stop);

  try {
    await waitFor(origin);
  } catch (reason) {
    stop();
    process.off('exit', stop);
    throw new Error(`${reason.message ?? reason}\n${stderr}`);
  }
  return { origin, stop };
}

function attributes(tag) {
  const found = {};
  for (const match of tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) found[match[1]] = match[2];
  return found;
}

function kindOf(url) {
  const pathname = new URL(url).pathname;
  if (pathname.endsWith('/') || pathname.endsWith('.html')) return 'html';
  if (pathname.endsWith('.css')) return 'css';
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) return 'js';
  if (pathname.endsWith('.woff2') || pathname.endsWith('.woff')) return 'font';
  if (/\.(jpe?g|png|webp|avif|svg)$/.test(pathname)) return 'image';
  return 'other';
}

/** Every code point the first paint can put on screen, for font selection. */
function firstPaintText(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ');
  // Whitespace and the invisible joiners are not shaping any face: a space
  // must not drag in a whole latin subset.
  const invisible = new Set([0x20, 0x09, 0x0a, 0x0d, 0x200b, 0x200c, 0x200d, 0xfeff]);
  return new Set(
    [...text]
      .map((char) => char.codePointAt(0))
      .filter((codePoint) => !invisible.has(codePoint)),
  );
}

function rangeCovers(ranges, codePoints) {
  for (const codePoint of codePoints) {
    for (const [start, end] of ranges) {
      if (codePoint >= start && codePoint <= end) return true;
    }
  }
  return false;
}

function parseUnicodeRange(value) {
  return value.split(',').map((part) => {
    const token = part.trim().replace(/^U\+/i, '');
    const [start, end] = token.split('-');
    return [parseInt(start, 16), parseInt(end ?? start, 16)];
  });
}

/** The font files the page actually downloads first, from the CSS it loads. */
function fontsFor(css, text) {
  const files = [];
  for (const block of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const body = block[1];
    const src = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(body);
    if (!src) continue;
    const range = /unicode-range:\s*([^;}]+)/.exec(body);
    if (range && !rangeCovers(parseUnicodeRange(range[1]), text)) continue;
    files.push(src[1]);
  }
  return files;
}

export async function collect(origin) {
  const page = await request(`${origin}/app/`);
  if (page.status !== 200) throw new Error(`/app/ answered ${page.status}`);

  const html = page.body.toString('utf8');
  const htmlUrl = `${origin}/app/`;
  const seen = new Map([[htmlUrl, 'html']]);
  const cssUrls = [];

  const add = (value) => {
    const url = new URL(value, htmlUrl).href;
    if (!seen.has(url)) seen.set(url, kindOf(url));
    return url;
  };

  for (const tag of html.matchAll(/<link[^>]*>/g)) {
    const attrs = attributes(tag[0]);
    if (attrs.href && attrs.rel === 'stylesheet') cssUrls.push(add(attrs.href));
    if (attrs.href && attrs.rel === 'preload' && attrs.as === 'image') add(attrs.href);
  }
  for (const tag of html.matchAll(/<script[^>]*>/g)) {
    const attrs = attributes(tag[0]);
    if (attrs.src) add(attrs.src);
  }
  for (const tag of html.matchAll(/<img[^>]*>/g)) {
    const attrs = attributes(tag[0]);
    if (attrs.src) add(attrs.src);
  }

  const text = firstPaintText(html);
  for (const cssUrl of cssUrls) {
    const css = await request(cssUrl);
    if (css.status !== 200) throw new Error(`${cssUrl} answered ${css.status}`);
    for (const font of fontsFor(css.body.toString('utf8'), text)) {
      add(new URL(font, cssUrl).href);
    }
  }

  // A module's own static imports are first paint too, and Vite never emits a
  // <script src> for them — only the entry chunk is referenced from the HTML.
  for (let index = 0; index < [...seen].length; index += 1) {
    const [url, kind] = [...seen][index];
    if (kind !== 'js') continue;
    const js = await request(url);
    if (js.status !== 200) throw new Error(`${url} answered ${js.status}`);
    for (const match of js.body.toString('utf8').matchAll(/\bfrom\s*["']([^"']+)["']/g)) {
      if (match[1].startsWith('.')) add(new URL(match[1], url).href);
    }
  }

  const rows = [];
  for (const [url, kind] of seen) {
    const res = url === htmlUrl ? page : await request(url);
    if (res.status !== 200) throw new Error(`${url} answered ${res.status}`);
    rows.push({ url: new URL(url).pathname, kind, bytes: res.bytes });
  }
  return rows;
}
