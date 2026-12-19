// Astro configuration for the app at /app/.
//
// The production CSP is `script-src 'self'; style-src 'self'` with no
// `unsafe-inline`, so stylesheets must be emitted as files:
// `inlineStylesheets: 'never'`. `base: '/app'` keeps every asset URL under
// the app's own root; `outDir: 'dist'` is what deploy rsyncs to `$DEST/app/`.
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://faal.navidam.ir',
  base: '/app',
  output: 'static',
  outDir: 'dist',
  build: {
    inlineStylesheets: 'never',
  },
  integrations: [react()],
});
