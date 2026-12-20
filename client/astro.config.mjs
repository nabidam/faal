// Astro configuration for the site at `/` (client/dist is the whole site).
//
// The production CSP is `script-src 'self'; style-src 'self'` with no
// `unsafe-inline`, so the built HTML may not carry an inline `<style>` or an
// inline `<script>`:
//
// - `inlineStylesheets: 'never'` emits every stylesheet as a file.
// - `assetsInlineLimit: 0` keeps hoisted page scripts as files too; Astro
//   inlines small ones by default, and an inlined one is a CSP violation.
// - The page therefore hydrates React with its own external `mount.ts` module
//   instead of a `client:*` directive: Astro's island loader inserts an inline
//   `<style>` and two inline `<script>` blocks into the document, which the
//   production header blocks. The component is still server-rendered by
//   `@astrojs/react` and hydrated in place, so the first paint is the book.
//
// `base` is left at Astro's default (`/`): the app owns the domain root, and
// every asset URL is absolute. `outDir: 'dist'` is what deploy rsyncs to
// `$DEST/`.
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://faal.navidam.ir',
  output: 'static',
  outDir: 'dist',
  build: {
    inlineStylesheets: 'never',
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
  integrations: [react()],
});
