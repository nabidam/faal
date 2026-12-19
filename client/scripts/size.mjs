#!/usr/bin/env node
// First-paint budget — the sum R1 and R17 are held to.
//
//   npm run size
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
// Fails above 400 KB total or 350 KB of JavaScript (PLAN § 7).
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

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = path.join(ROOT, 'client', 'dist');
const TOTAL_BUDGET = 400 * 1024;
const JS_BUDGET = 350 * 1024;

const KB = 1024;

function freePort() {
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

function request(url) {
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

async function waitFor(origin) {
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

async function collect(origin) {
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

function format(bytes) {
  return `${(bytes / KB).toFixed(1)} KB`;
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error(`size: ${path.relative(ROOT, DIST)}/index.html is missing; run \`npm run build\``);
    return 1;
  }

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    'python3',
    ['scripts/preview.py', '--compress', '--port', String(port)],
    { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] },
  );

  const stop = () => {
    if (!server.killed) server.kill('SIGTERM');
  };
  process.on('exit', stop);

  try {
    await waitFor(origin);
    const rows = await collect(origin);

    const total = rows.reduce((sum, row) => sum + row.bytes, 0);
    const js = rows.filter((row) => row.kind === 'js').reduce((sum, row) => sum + row.bytes, 0);

    console.log('first paint, gzipped as served:');
    const width = Math.max(...rows.map((row) => row.url.length), 'resource'.length);
    console.log(`  ${'resource'.padEnd(width)}  ${'kind'.padEnd(5)}  bytes`);
    for (const row of rows) {
      console.log(`  ${row.url.padEnd(width)}  ${row.kind.padEnd(5)}  ${format(row.bytes)}`);
    }
    console.log('');
    console.log(`  total  ${format(total)} / ${format(TOTAL_BUDGET)}`);
    console.log(`  js     ${format(js)} / ${format(JS_BUDGET)}`);

    const failures = [];
    if (total > TOTAL_BUDGET) failures.push(`total ${format(total)} exceeds ${format(TOTAL_BUDGET)}`);
    if (js > JS_BUDGET) failures.push(`js ${format(js)} exceeds ${format(JS_BUDGET)}`);
    if (failures.length) {
      for (const failure of failures) console.error(`size: ${failure}`);
      return 1;
    }
    return 0;
  } finally {
    stop();
    process.off('exit', stop);
  }
}

process.exitCode = await main();
