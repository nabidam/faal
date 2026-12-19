// Unit suite — U5. Vitest only sees `*.test.ts`; the `*.spec.ts` files are the
// Playwright journeys and belong to `test:e2e`.
//
// Two obligations live here:
// - the shared contract gate (`assertDrawResponse`) rejects each class of
//   violation the plan names, so no adapter can paint half a page;
// - the fixtures adapter honours `exclude` (R5), stays inside its snapshot, and
//   rejects an aborted draw as `no_ghazal` instead of resolving into a stale
//   reader.

import { describe, expect, it } from 'vitest';
import { fixturesCorpus } from '../../src/corpus/fixtures';
import snapshot from '../../src/fixtures/corpus.json';
import { CorpusError } from '../../src/corpus/types';
import { assertDrawResponse } from '../../src/corpus/validate';

/** The plan's sample payload (PLAN § 4, corpus API). */
function payload() {
  return {
    schema: 1,
    corpus: '2026-12-19',
    ghazal: {
      number: 12,
      title: null,
      metre: 'مفاعلن فعلاتن مفاعلن فعلن',
      couplets: [{ first: 'الف', second: 'ب' }],
      attribution: {
        edition: 'ganjoor-495',
        url: 'https://ganjoor.net/hafez/ghazal/sh12',
      },
    },
    faal: { text: 'ای صاحب فال', source: 'recovered', reviewed: '2026-12-19' },
  };
}

type Mutable = ReturnType<typeof payload>;

/** The code a call fails with, or the fact that it did not. */
function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (reason) {
    return reason instanceof CorpusError ? reason.code : 'not-a-corpus-error';
  }
  return 'no-throw';
}

describe('assertDrawResponse', () => {
  it('accepts the plan’s sample payload', () => {
    expect(codeOf(() => assertDrawResponse(payload()))).toBe('no-throw');
    expect(assertDrawResponse(payload()).ghazal.couplets).toHaveLength(1);
  });

  const violations: [string, (value: Mutable) => void][] = [
    ['a missing schema', (value) => delete (value as { schema?: unknown }).schema],
    ['a wrong schema', (value) => ((value as { schema: unknown }).schema = 2)],
    ['empty couplets', (value) => (value.ghazal.couplets = [])],
    ['couplets absent', (value) => delete (value.ghazal as { couplets?: unknown }).couplets],
    ['a missing faal.text', (value) => delete (value.faal as { text?: unknown }).text],
    ['an empty faal.text', (value) => (value.faal.text = '   ')],
    ['a missing faal.reviewed', (value) => delete (value.faal as { reviewed?: unknown }).reviewed],
    ['a non-ISO faal.reviewed', (value) => (value.faal.reviewed = '2026-12-19T00:00:00Z')],
    ['an impossible faal.reviewed', (value) => (value.faal.reviewed = '2026-13-40')],
  ];

  it.each(violations)('rejects %s as a contract violation', (_name, mutate) => {
    const value = payload();
    mutate(value);
    expect(codeOf(() => assertDrawResponse(value))).toBe('contract');
  });
});

describe('fixturesCorpus.draw', () => {
  it('never returns the excluded number and stays uniform over the rest', async () => {
    const EXCLUDED = 12;
    // The fixture numbers are not a contiguous 1–30 list (the corpus skips
    // the ghazals with no reviewed فال), so the expected pool comes from the
    // snapshot itself rather than from a hard-coded ceiling.
    const pool = snapshot.records
      .map((record) => record.ghazal.number)
      .filter((number) => number !== EXCLUDED);
    const counts = new Map<number, number>();

    for (let index = 0; index < 400; index += 1) {
      const draw = await fixturesCorpus.draw({ exclude: EXCLUDED });
      const number = draw.ghazal.number;
      expect(number).not.toBe(EXCLUDED);
      expect(pool).toContain(number);
      counts.set(number, (counts.get(number) ?? 0) + 1);
    }

    // 30 records, one excluded: the other 29 all stay reachable. The pick is
    // uniform over the 29: chi-square with 28 degrees of freedom stays far
    // below its 99.9 % critical value (58) at 400 draws, while a pick that
    // favoured part of the pool would blow past it.
    expect(counts.has(EXCLUDED)).toBe(false);
    expect(counts.size).toBe(pool.length);
    expect(Math.min(...counts.values())).toBeGreaterThan(0);
    const mean = 400 / pool.length;
    const chiSquare = [...counts.values()].reduce(
      (total, count) => total + ((count - mean) ** 2) / mean,
      0,
    );
    expect(chiSquare).toBeLessThan(58);
  });

  it('carries an ISO reviewed date on every draw (R6)', async () => {
    for (let index = 0; index < 20; index += 1) {
      const draw = await fixturesCorpus.draw();
      expect(draw.faal.reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(draw.schema).toBe(1);
    }
  });

  it('rejects a pre-aborted or interrupted draw as no_ghazal', async () => {
    const early = new AbortController();
    early.abort();
    await expect(fixturesCorpus.draw({ signal: early.signal })).rejects.toMatchObject({
      code: 'no_ghazal',
    });

    const live = new AbortController();
    const pending = fixturesCorpus.draw({ signal: live.signal });
    live.abort();
    await expect(pending).rejects.toMatchObject({ code: 'no_ghazal' });
  });
});
