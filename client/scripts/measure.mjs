#!/usr/bin/env node
// R1, measured — Lighthouse mobile against the same compressed preview the
// size budget reads (PLAN § 7).
//
//   npm run measure
//
// It builds nothing: `npm run build` has to have run (the preview serves
// `client/dist`). It starts `scripts/preview.py --compress`, drives the
// installed stable Chrome through Lighthouse at 390×844 with the mobile
// simulated throttling preset, and prints the three numbers R1 names:
//
//   LCP                  ≤ 2.5 s
//   CLS                  < 0.1
//   first-paint transfer ≤ 400 KB gzipped — the same sum `npm run size` gates,
//                        because there is one definition of it, not two
//
// and the browser's own total transfer for the whole load, for the record.
// Exits 1 when LCP or CLS misses; exits 0 with an explicit `skip:` line when
// there is no Chrome on the machine to measure with — a skip that says so is
// honest, a silent pass is not.

import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { TOTAL_BUDGET, collect, format, startPreview } from './first-paint.mjs';

const LCP_BUDGET_MS = 2_500;
const CLS_BUDGET = 0.1;

async function main() {
  let preview;
  try {
    preview = await startPreview();
  } catch (reason) {
    console.error(`measure: ${reason.message ?? reason}`);
    return 1;
  }

  let chrome;
  try {
    chrome = await launch({
      chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
      logLevel: 'error',
    });
  } catch (reason) {
    preview.stop();
    console.log(`measure: skip: no Chrome to measure with (${reason.message ?? reason})`);
    return 0;
  }

  try {
    const result = await lighthouse(`${preview.origin}/app/`, {
      port: chrome.port,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance'],
      formFactor: 'mobile',
      screenEmulation: {
        mobile: true,
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        disabled: false,
      },
      throttlingMethod: 'simulate',
    });

    const lhr = result.lhr;
    const lcp = lhr.audits['largest-contentful-paint'].numericValue;
    const cls = lhr.audits['cumulative-layout-shift'].numericValue;
    const transfer = lhr.audits['total-byte-weight'].numericValue;
    const rows = await collect(preview.origin);
    const firstPaint = rows.reduce((sum, row) => sum + row.bytes, 0);

    console.log(`measure: lighthouse ${lhr.lighthouseVersion}, mobile 390×844, simulated throttling`);
    console.log(`         ${preview.origin}/app/ (gzip, production CSP)`);
    console.log('');
    console.log(`  LCP                  ${(lcp / 1000).toFixed(2)} s   (budget ${(LCP_BUDGET_MS / 1000).toFixed(2)} s)`);
    console.log(`  CLS                  ${cls.toFixed(3)}     (budget < ${CLS_BUDGET.toFixed(1)})`);
    console.log(
      `  first-paint transfer ${format(firstPaint)}  (budget ${format(TOTAL_BUDGET)}, the npm run size sum)`,
    );
    console.log(`  total transfer       ${format(transfer)}  (this load; the still and the clips are not first paint)`);
    console.log('');

    for (const warning of lhr.runWarnings ?? []) console.error(`measure: warning: ${warning}`);

    const failures = [];
    if (lcp > LCP_BUDGET_MS) failures.push(`LCP ${(lcp / 1000).toFixed(2)} s exceeds 2.5 s`);
    if (cls >= CLS_BUDGET) failures.push(`CLS ${cls.toFixed(3)} is not under 0.1`);
    if (failures.length) {
      for (const failure of failures) console.error(`measure: ${failure}`);
      return 1;
    }
    return 0;
  } catch (reason) {
    console.error(`measure: ${reason instanceof Error ? reason.message : reason}`);
    return 1;
  } finally {
    await chrome.kill();
    preview.stop();
  }
}

process.exitCode = await main();
