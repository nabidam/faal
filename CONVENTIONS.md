# Conventions

One page. Applies to the whole repo: the root coming-soon page and `client/` (the app).

## Two areas, two rule sets

- **Root page** (`index.html`, `assets/css/main.css`): still no build step, **no JavaScript**,
  no third-party requests. The SEO invariants in `AGENTS.md` remain in force. Do not add app
  code here.
- **App** (`client/`): Astro 5 + React islands + TypeScript. This is the only place JavaScript
  lives. It must run under the production CSP (`script-src 'self'`, no `unsafe-inline`) and
  must not ship the full corpus.

## Naming

- TypeScript: `camelCase` values, `PascalCase` components and types, `kebab-case` files
  (`share-sheet.tsx`), one island per file, domain terms in English (`draw`, `share`, `card`)
  and all user-visible strings in Persian.
- CSS: tokens are `--kebab-case` in `client/src/styles/tokens.css`; component classes are
  `block__element--modifier`. No raw hex in components — only tokens.
- Data: `ghazal.number` is the identity, `faal.reviewed` is the publication gate, `corpus` is
  the snapshot date. Persian digits are a rendering concern, never stored.

## Error style

- The adapter returns typed results or throws `CorpusError` with a `code`
  (`no_ghazal | rate_limited | unavailable | contract`) — never a bare `Error`.
- **Codes are canonical; the server's `message` is diagnostic and never rendered.** The UI
  owns one Persian sentence and one recovery control per code. No codes, no English.
- `unavailable` and `rate_limited` retry once automatically (honouring `Retry-After`, default
  1.5 s) before showing the retry control; `no_ghazal` is manual-retry only.
- A contract violation — wrong `schema`, empty `couplets`, missing `faal.text`, or
  `faal.reviewed` absent/not ISO — is a hard failure of the draw, not a partial page.
- Never swallow a rejection: every `catch` either maps a code or rethrows.

## CSP

The app is served under `script-src 'self'; style-src 'self'` with no `unsafe-inline`. So: no
inline `<style>` (Astro `inlineStylesheets: 'never'`), no markup-level `style` attribute, and
no eval. Dynamic styling goes through CSSOM or a class. A `securitypolicyviolation` event in
the console is a failing test, not a warning.

## Tests

- Unit (Vitest): fixtures gate, manifest parsing, RTL wrapping, error mapping.
- Contract (Vitest): one suite runs against both the fixtures and HTTP adapters; the HTTP run
  uses a local mock server serving the same fixtures.
- E2E (Playwright): `test/kernel.spec.ts` is the kernel journey, written once and run on every
  unit. Add specs only for module obligations or a bug the walkthrough found.
- Accessibility: `@axe-core/playwright`, zero violations per screen state.
- Media and poster derivatives are committed artifacts, not generated in the build.

## Commits

Conventional, imperative, scoped, cycle-qualified unit id:

```
feat: open the book into the page [001-client/U1]
fix: keep the فال block inside the page field [001-client/U2]
docs: scope the no-JS rule to the root page [001-client/U0]
chore: re-encode the doorway clips [001-client/U3]
```

One unit per commit; the ledger holds status, never SHAs.

## Verify

```
make app-fixtures   # regenerate client fixtures from data/ (fails on unreviewed fal)
make verify-app     # app: install, types, build, fixtures --check, size, unit, contract, e2e, axe
make verify         # live site: status codes and SEO files
make preview        # repo at /  and client/dist at /app/ on :8080
```

Both must be green before a unit is called done. `make verify` is production-facing and only
runs when the deploy changed.
