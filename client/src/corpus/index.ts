// The corpus mode switch — one place that decides where a draw comes from.
//
// The default build is the fixtures adapter: the app ships a handful of
// generated records (R17), requests no endpoint at all, and every test that
// existed before U8 keeps that first paint byte for byte. Only a build made
// with `PUBLIC_CORPUS=http` selects the HTTP adapter (`http.ts`), which speaks
// the plan's `/api/v1/draw` contract over the same-origin path.
//
// `PUBLIC_CORPUS` is read through `import.meta.env`, so Vite inlines the
// decision at build time: the default build has no reachable reference to the
// HTTP module, and the HTTP build swaps the adapter without touching the
// island. The dynamic import keeps `http.ts` in its own chunk, which is only
// fetched when a draw actually runs in HTTP mode — it is not part of the
// default first paint (R1/R17).
//
// The switch is documented in CONVENTIONS.md § Verify.

import { fixturesCorpus } from './fixtures';
import { CorpusError, type Corpus, type DrawOptions, type DrawResponse } from './types';

type Mode = 'fixtures' | 'http';

const MODE: Mode = import.meta.env.PUBLIC_CORPUS === 'http' ? 'http' : 'fixtures';

let http: Promise<Corpus> | undefined;

/** The HTTP adapter, loaded once; a failed load is retryable, not cached. */
function loadHttp(): Promise<Corpus> {
  http ??= import('./http')
    .then((module) => module.httpCorpus)
    .catch(() => {
      http = undefined;
      throw new CorpusError('unavailable', 'the HTTP adapter failed to load');
    });
  return http;
}

/** The adapter the island draws through. Never a cross-origin request. */
export const corpus: Corpus = {
  async draw(options?: DrawOptions): Promise<DrawResponse> {
    if (MODE !== 'http') return fixturesCorpus.draw(options);
    return (await loadHttp()).draw(options);
  },
};
