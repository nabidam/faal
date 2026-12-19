// Client entry: hydrate the doorway island in place.
//
// The page is server-rendered by `@astrojs/react` into `#app-root`, so the
// closed book is the first paint and there is nothing to wait for but the
// markup. Hydration is done here, from an external module, rather than with a
// `client:*` directive because Astro's island loader brings inline `<script>`
// and `<style>` blocks and the production CSP allows neither (see
// astro.config.mjs).
//
// `base` travels on the element's data attribute so the module needs no build
// define to find `/app/assets/...`.

import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import Doorway from '../islands/doorway.tsx';
import { installShareSeam } from '../share/seam.ts';

const root = document.getElementById('app-root');

if (root) {
  const base = root.dataset.base || '/app/';
  hydrateRoot(root, createElement(Doorway, { base }));
  // U6's documented test seam; U7's sheet calls the same modules directly.
  installShareSeam(base);
}
