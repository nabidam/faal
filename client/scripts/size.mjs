#!/usr/bin/env node
// First-paint budget — the sum R1 and R17 are held to (PLAN § 7).
//
//   npm run size
//
// The accounting itself lives in scripts/first-paint.mjs, because `npm run
// measure` prints the same number from the same server; this file is only the
// report and the gate. Fails above 400 KB total or 350 KB of JavaScript.

import {
  JS_BUDGET,
  TOTAL_BUDGET,
  collect,
  format,
  startPreview,
} from './first-paint.mjs';

async function main() {
  let preview;
  try {
    preview = await startPreview();
  } catch (reason) {
    console.error(`size: ${reason.message ?? reason}`);
    return 1;
  }

  const stop = preview.stop;
  process.on('exit', stop);

  try {
    const rows = await collect(preview.origin);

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
