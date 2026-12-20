# Conventions

One page. Applies to the whole repo: the root coming-soon page, `client/` (the app) and
`server/` (the draw service).

## Three areas, three rule sets

- **Root page** (`index.html`, `assets/css/main.css`): still no build step, **no JavaScript**,
  no third-party requests. The SEO invariants in `AGENTS.md` remain in force. Do not add app
  code here.
- **App** (`client/`): Astro 5 + React islands + TypeScript. This is the only place JavaScript
  lives. It must run under the production CSP (`script-src 'self'`, no `unsafe-inline`) and
  must not ship the full corpus.
- **Service** (`server/`): one plain ASGI callable on uvicorn, standard library only. No
  framework, no ORM, no database, no per-request file read.

## Naming

- TypeScript: `camelCase` values, `PascalCase` components and types, `kebab-case` files
  (`share-sheet.tsx`), one island per file, domain terms in English (`draw`, `share`, `card`)
  and all user-visible strings in Persian.
- CSS: tokens are `--kebab-case` in `client/src/styles/tokens.css`; component classes are
  `block__element--modifier`. No raw hex in components — only tokens.
- Data: `ghazal.number` is the identity, `faal.reviewed` is the publication gate, `corpus` is
  the snapshot date. Persian digits are a rendering concern, never stored.
- Python: `snake_case` functions and modules, `PascalCase` for classes (`Corpus`, `Settings`,
  `InFlightGuard`); the wire's English words (`draw`, `corpus`, `exclude`) keep their names.
  No Persian in an identifier or a log line.

## Error style

- The adapter returns typed results or throws `CorpusError` with a `code`
  (`no_ghazal | rate_limited | unavailable | contract`) — never a bare `Error`.
- **Codes are canonical; the server's `message` is diagnostic and never rendered.** The UI
  owns one Persian sentence and one recovery control per code. No codes, no English.
- `unavailable` and `rate_limited` retry once automatically (honouring `Retry-After`, default
  1.5 s) before showing the retry control; `no_ghazal` is manual-retry only.
- A contract violation — wrong `schema`, empty `couplets`, missing `faal.text`, or
  `faal.reviewed` absent/not ISO — is a hard failure of the draw, not a partial page.
- **One grammar at every door.** The service and nginx both answer
  `{"error":{"code":…,"message":…}}` as JSON with `no-store`; nginx's own `429`
  (`rate_limited`) and `503` (`unavailable`) carry `Retry-After: 2`. The client reads only
  `code`.
- Never swallow a rejection: every `catch` either maps a code or rethrows.

## CSP

The app is served under `script-src 'self'; style-src 'self'` with no `unsafe-inline`. So: no
inline `<style>` (Astro `inlineStylesheets: 'never'`), no markup-level `style` attribute, and
no eval. Dynamic styling goes through CSSOM or a class. A `securitypolicyviolation` event in
the console is a failing test, not a warning.

## Tests

- Unit (Vitest): fixtures gate, manifest parsing, RTL wrapping, error mapping.
- Contract (Vitest): one suite runs against both the fixtures and HTTP adapters; the HTTP run
  uses a local mock server serving the same fixtures. `make verify-server` adds the third
  origin: the real service, via `test:contract:service`.
- Server (unittest): `server/test/` drives the ASGI callable directly — no socket, no
  dependency: the corpus gate, pairing, uniformity, `exclude`/404, routing, headers, error
  shapes, the in-flight cap, and the nginx zones and error bodies as text.
- Adapter mode: the default build draws from fixtures and never requests `/api/v1`; only
  `PUBLIC_CORPUS=http npm run build` selects `src/corpus/http.ts` (same origin, `/api/v1/draw`).
- E2E (Playwright): `test/kernel.spec.ts` is the kernel journey, written once and run on every
  unit. Add specs only for module obligations or a bug the walkthrough found.
- Accessibility: `@axe-core/playwright`, zero violations per screen state.
- Media and poster derivatives are committed artifacts, not generated in the build.

## Media

Derivatives are committed artifacts under `client/public/assets/media/`, built once from
the gitignored masters in `client/media-src/` (never deployed), never in the build:

```bash
# the doorway clip: one asset, H.264, 720×1280, CRF 30, 30 fps, +faststart, audio
# stripped. It lives under client/src/assets/media/ (not client/public/): the
# island imports it, so Vite hashes it into /app/_astro/ and nginx serves it
# `immutable`. The three supplied shots are joined here, with their dead holds
# trimmed and each shot played at its own rate (5 s masters at 1.5×, the 3 s zoom
# at 1.75×):
#   shot one   frames 2–118 of first.mp4   (0.1 s closed-book beat)
#   shot two   frames 0–69  of second.mp4  (its last 2.1 s is a hold on the page)
#   shot three frames 0–46  of third.mp4   (its last 1.1 s is a hold on the page)
# The cuts land where the shots already match frame for frame, so the joins are
# invisible; the result is 6.33 s in one request instead of 10 s in three.
# 30 fps because 24 fps would drop every third frame of the 1.5× master; the
# extra frames cost ~1 % of the file at this CRF.
ffmpeg -y -i client/media-src/first.mp4 -i client/media-src/second.mp4 \
  -i client/media-src/third.mp4 -filter_complex "\
[0:v]trim=start_frame=2:end_frame=119,setpts=(PTS-STARTPTS)/1.5,fps=30[a];\
[1:v]trim=start_frame=0:end_frame=70,setpts=(PTS-STARTPTS)/1.5,fps=30[b];\
[2:v]trim=start_frame=0:end_frame=47,setpts=(PTS-STARTPTS)/1.75,fps=30[c];\
[a][b][c]concat=n=3:v=1:a=0,scale=720:1280[out]" -map "[out]" \
  -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -profile:v high -level 4.0 \
  -movflags +faststart -an client/src/assets/media/doorway.mp4
# the still: the zoomed 1530×2720 last frame -> 1280×2276 (ratio 0.5625), q74
node -e "require('./client/node_modules/sharp')('client/media-src/end_zoomed.jpg') \
  .resize({width:1280}).jpeg({quality:74,mozjpeg:true}) \
  .toFile('client/public/assets/media/page-still.jpg')"
# the poster: first frame at 720 wide, q74 (<= 120 KB)
node -e "require('./client/node_modules/sharp')('client/media-src/first_frame.jpg') \
  .resize({width:720}).jpeg({quality:74,mozjpeg:true}) \
  .toFile('client/public/assets/media/book-poster.jpg')"
```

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
make verify-app     # app: install, types, build, fixtures --check, size, measure, unit, contract, e2e, axe
make server-corpus-check  # fail if server/corpus.json is stale or hand-edited
make verify-server  # corpus --check, uv sync --frozen, server unittest, contract + api e2e
make verify         # live site: root page + head checksum, SEO files, /app/, the draw door
make preview        # repo at /  and client/dist at /app/ on :8080
```

`npm run measure` is R1's own number: Lighthouse mobile at 390×844 against the same
compressed preview `npm run size` reads, failing above 2.5 s LCP or 0.1 CLS, and printing
the same gzipped first-paint sum. It runs inside `make verify-app` and says `skip:` when
the machine has no Chrome.

`make verify-server` and `make verify-app` must be green before a unit is called done. Only
`make server-corpus` writes `server/corpus.json`; only `make app-fixtures` writes the client
fixtures. `make verify` is production-facing and only runs when the deploy changed.
