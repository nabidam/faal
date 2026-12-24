// The corpus mode switch — one place that decides where a draw comes from.
//
// - `fixtures` (default): ships the small generated fixture set for fast tests
//   and local suites without needing generated shard requests.
// - `static` (production build, `PUBLIC_CORPUS=static`): fetches the build-time
//   `/data/index.json` + `/data/ghazals/<n>.json` shards over the same origin.
//   Zero backend required.
// - `http` (`PUBLIC_CORPUS=http`): kept for the contract/http test suites.
//
// `PUBLIC_CORPUS` is read through `import.meta.env`, so Vite inlines the
// decision at build time and lazy-loads the selected adapter only on draw.

import { fixturesCorpus } from './fixtures';
import { CorpusError, type Corpus, type DrawOptions, type DrawResponse } from './types';

type Mode = 'fixtures' | 'static' | 'http';

const RAW_MODE = import.meta.env.PUBLIC_CORPUS;
const MODE: Mode =
  RAW_MODE === 'static' ? 'static' : RAW_MODE === 'http' ? 'http' : 'fixtures';

let remote: Promise<Corpus> | undefined;

/** The active remote adapter, loaded once; a failed load is retryable. */
function loadRemote(): Promise<Corpus> {
  remote ??= (
    MODE === 'static'
      ? import('./static').then((module) => module.staticCorpus)
      : import('./http').then((module) => module.httpCorpus)
  ).catch(() => {
    remote = undefined;
    throw new CorpusError('unavailable', 'the corpus adapter failed to load');
  });
  return remote;
}

/** The adapter the island draws through. Never a cross-origin request. */
export const corpus: Corpus = {
  async draw(options?: DrawOptions): Promise<DrawResponse> {
    if (MODE === 'fixtures') return fixturesCorpus.draw(options);
    return (await loadRemote()).draw(options);
  },
};
