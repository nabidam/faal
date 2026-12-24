// Client entry for per-ghazal reading pages (`/ghazal/<n>/`).
// Hydrates `GhazalTools` from an external module so the production CSP
// (`script-src 'self'; style-src 'self'`) stays clean with no inline scripts.

import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import GhazalTools from '../islands/ghazal-tools.tsx';
import { installShareSeam } from '../share/seam.ts';

const root = document.getElementById('ghazal-tools-root');

if (root) {
  const base = root.dataset.base || '/';
  const number = Number(root.dataset.ghazalNumber);
  if (Number.isInteger(number) && number > 0) {
    hydrateRoot(root, createElement(GhazalTools, { base, ghazalNumber: number }));
    installShareSeam(base);
  }
}
