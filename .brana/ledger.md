# Ledger — 001-client

Plan: `specs/001-client/PLAN.md`. Branch: `cycle/001-client`.
Rows are terminal only in commits; the in-progress row is uncommitted controller state.

| Unit | Outcome | Status | Date |
| --- | --- | --- | --- |
| U0 | scaffold, lockfile, fixtures gate, preview server, verify-app | done | 2026-12-19 |
| U1 | walking skeleton KJ1–KJ3 | done | 2026-12-19 |
| U2 | manuscript page | done | 2026-12-19 |
| U3 | reveal | done | 2026-12-19 |
| U4 | media and doorway motion | done | 2026-12-19 |
| U5 | draw state machine | done | 2026-12-19 |
| U6 | share composer | done | 2026-12-19 |
| U7 | share sheet | done | 2026-12-19 |
| U8 | HTTP adapter and contract suite | done | 2026-12-19 |
| U9 | a11y and performance pass | done | 2026-12-19 |
| U10 | perimeter, docs, deploy | done | 2026-12-20 |
| F1 | no blank reading surface, live recovery after skip | done | 2026-12-20 |
| F2 | nothing focusable before it is painted | done | 2026-12-20 |
| F3 | 25-couplet stress case and the glyph screenshot | done | 2026-12-20 |
| F4 | save disabled without a card; a dropped template is visible | done | 2026-12-20 |
| F5 | re-review minors: foot fade, sheet retry, reduced busy, 8 s deadline, five viewports | done | 2026-12-20 |
| C1 | zoomed page art, third cinematic clip, wide body field, fixed folio | done | 2026-12-19 |
| C2 | one-page bayts (two hemistiches a line), no number rule, فال on its own page, fixed foot | done | 2026-12-19 |
| C3 | Mirza for the verse, unwrapped hemistiches (Ganjoor setting), dense bayt gaps, ghazal foot carries only «تعبیر فال» | done | 2026-12-19 |
| C4 | verse fitted per page (`--verse-size`, 8–16 px), visible caesura at phone sizes | done | 2026-12-19 |
| C5 | stacked hemistiches by default (paired kept where it fits larger), no foot caption or source on the ghazal page, «تعبیر فال» alone beneath the poem | done | 2026-12-19 |

## Cycle footer

- Plan: `specs/001-client/PLAN.md`, 3,153 words at close (`wc -w`); CONVENTIONS 710; DESIGN 3,053.
- Units: 11 (U0–U10), fix units: 5 (F1–F4 from the branch review, F5 from its re-review).
- Commits on `cycle/001-client`: 17 (11 units, 5 fixes, 1 docs).
- Agent invocations: 1 controller session, 12 implementer subagents, 2 reviewers (branch + fix diff).
- Plan patches mid-cycle: 4 — narrow state (landscape only), `Corpus` seam gains `exclude`/`signal`,
  templates path `client/public/templates/`, the two test seams stated.
- Verified at close: `make verify-app` green — astro 0/0, fixtures 30, size 314/400 KB (JS 95/350),
  Lighthouse LCP 1.80 s / CLS 0.000, unit 24, contract 21, e2e 45, axe 29 runs / 0 violations.
- Not done here: the owner's walkthrough (PLAN §8) and the deploy (`make deploy` + `make nginx`);
  `/app/` is a live 404 until then, and `make verify` fails on it by design.
- Later: deployed with 002 on 2026-12-20; `/app/` is live and `make verify` is green.

# Ledger — 002-server

Plan: `specs/002-server/PLAN.md`. Branch: `cycle/002-server`.
Rows are terminal only in commits; the in-progress row is uncommitted controller state.

| Unit | Outcome | Status | Date |
| --- | --- | --- | --- |
| U0 | server scaffold, one builder, corpus gate, api targets | done | 2026-12-19 |
| U1 | walking skeleton: draw, health, preview proxy, api e2e | done | 2026-12-19 |
| U2 | publication gate in the loader and the generator | done | 2026-12-19 |
| U3 | uniform draw, the seeded RNG seam and the exhausted-pool edge | done | 2026-12-20 |
| U4 | nginx limits and the in-process in-flight guard | done | 2026-12-20 |
| U5 | deploy order, build-mode guard and the live checks | done | 2026-12-20 |
| U6 | docs and close | done | 2026-12-20 |
| F1 | one journal line with the corpus date and the published count | done | 2026-12-20 |
| F2 | deployment review: unit env, api tree denies, public-door gate, rollback | done | 2026-12-20 |
| F3 | re-review: 429/503 access log, guarded restart, restoring rollback, api wall in verify | done | 2026-12-20 |
| F4 | privacy re-check: the error log, the backup copy, the door body, bare /api | done | 2026-12-20 |
| F5 | status-only api log, silent :80, strict backups, honest rollback outcome | done | 2026-12-20 |
| F6 | api-install installs the unit on the host, not on the laptop | done | 2026-12-20 |

## Cycle footer

- Plan: `specs/002-server/PLAN.md`, 2,285 words at close (`wc -w`); CONVENTIONS 971;
  DEPLOY 1,790.
- Units: 6 (U0–U6), fix units: 6 (F1 — R12's boot line; F2 — the deployment review: literal
  `%h` in `Environment=`, `/server/` served publicly, draw access log, missing rollback; F3 —
  the re-review: the `429`/`503` path still logged the address and `exclude`, the restart and
  `uv sync` were unguarded, the rollback restored only `server/`; F4 — the error log still
  carried the address and `exclude`, the backup copy swallowed its own failure, the door gate
  matched any body; F5 — `crit` left a refusal with no trace at all, the `:80` redirect was
  still logged, and a rollback that failed read as "nothing to restore"). One
  drive-by fix on the branch: `test: measure the page after its reveal settles` — a
  pre-existing flake, not a 002 unit.
- Commits on `cycle/002-server`: 18 (7 unit commits for U0–U5 — U0 landed with its own fix —
  6 fixes, 1 drive-by, 4 docs). The ledger holds status, never SHAs.
- Plan patches mid-cycle: 2 — the published pool 170 → 168, and the corpus size estimate
  255 → 405 KB (`server/corpus.json` is 404 KB).
- Verified at close: `make verify-server` green — 75 server tests, 25 contract tests against
  the real service, and the api e2e; `make verify-app` green — unit 26, contract 21, e2e 49,
  axe 31 runs / 0 violations, Lighthouse LCP 1.80 s / CLS 0.000.
- Deployed 2026-12-20: `make nginx` (vhost now proxies `/api/`), the unit installed with
  `make api-install`, `make deploy` (api → app → root, health poll on loopback and at the
  public door) and `make verify` — every check green, including the api wall, the draw shape
  and the bounded 26-request trip on production (22 × 200, 3 × 429 with `Retry-After: 2`,
  then 200). `/app/` is live and `noindex, nofollow`; the draw serves 168 published records.
- Merged into `main` on 2026-12-20 (fast-forward, `cycle/001-client` then `cycle/002-server`);
  remaining: the owner's walkthrough (PLAN §8).
