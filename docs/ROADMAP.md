# Roadmap

From «به‌زودی» page to the real فال حافظ app, on the same URL. Data decisions live in
[DATA.md](DATA.md); this file is the order of work and what "done" means for each phase.

Guiding rule: **the page that is live today is never broken by work on the app.** Every
phase keeps `https://faal.navidam.ir/` returning 200 with valid TLS and indexable content.

**Parked, except the app.** Phases 4 and 6 wait for the corpus. The work in front of us is
data: [DECISION.md](DECISION.md) settles which corpus is published (the modern compilation
Meikade and Pasargad carry in two typings, 493 texts, plus ghazals 452 and 460 from
kurdsofts' expanded edition of it), and what remains is deciding 210 diffs and skimming 283
clean records. Phase 3 (`001-client`) runs beside that work: it ships the door over the
reviewed pairs, and the reviewed set grows behind the same contract, so nothing unreviewed can
reach a reader. Audio and provenance still wait until the text is clean and complete. The
extraction itself is done and documented in [IMPORT.md](IMPORT.md); the 45 damaged recovered
texts are no longer on the critical path.

---

## Phase 0 — Coming-soon page (done, one item pending)

- [x] Static page, Persian RTL, zero JS, no third-party requests
- [x] Self-hosted Vazirmatn + Lalezar, 206 KB over the wire
- [x] SEO: canonical, hreflang, OG/Twitter card, JSON-LD `@graph`, `sitemap.xml`, allow-all
      `robots.txt`, PWA manifest, Persian 404
- [x] nginx vhost: TLS, HSTS, CSP, gzip, caching, ACME webroot, certbot renewal dry-run
- [x] Lighthouse production: SEO 100 / A11y 100 / BP 100 / Perf 93–94
- [x] **Google Search Console**: property verified (HTML tag, live in `index.html`)
- [ ] GSC: submit `sitemap.xml`, request indexing for `/`
- [ ] Bing: import from GSC, submit the same sitemap

---

## Phase 1 — Text foundation

Goal: a frozen, normalized Hafez corpus we can build on for years.

- [x] Pin a `ganjoor-data` commit SHA (`0a5a4da…`); recorded in `data/meta.json`
- [x] Fetch `poets/hafez/**` only (repo is ~1.07 GB; the Hafez subtree is small)
- [x] Build `data/hafez.json`: 692 records (495 غزل + قطعه/رباعی/قصیده/منتسب)
- [x] Keep `text_vocalized` and `text_plain`; strip diacritics, normalize `ی/ک`
- [x] `scripts/build-data.py` — `make data` rebuilds from the pin, never hand-edited
- [x] Flag poems without metre (64 of 692 — Ganjoor has no rhythm string for them)
- [ ] Spot-check 20 ghazals against the scanned print; log discrepancies
- [ ] Decide and freeze numbering (495 vs edition order)
- [ ] Normalize ZWNJ and punctuation inside hemistiches (still as Ganjoor prints them)

Done when: one command rebuilds `data/hafez.json` from a pinned source, and a diff against
the previous build is reviewable.

---

## Phase 2 — فال texts (the editorial work)

Goal: 495 entries in one consistent historical voice.

- [x] Extract 241 «تعبیر غزل» blocks from the scan's OCR; repair them
      (`data/faal-draft.json`, `source: recovered`, `reviewed: null`)
- [x] Extract the remaining 152 — all 393 headers are now drafted (`faal-repair.py`,
      `FAAL_LLM_KEY` from `.env`)
- [x] Re-cut the appendix by page geometry (`scripts/faal-layout.py`): **414** fal texts
- [x] Read them off the page image instead of the OCR (`scripts/faal-vision.py`): 16 with
      `[نامعلوم]` instead of 58, 5 without a final stop instead of 28
- [x] Read the 25 leaves whose heading the OCR destroyed at a fixed crop
      (`scripts/faal-recover.py`): **439** فال texts, 89 % of the divan
- [x] Resolve fal → ghazal: `ghazal = leaf − 49` (`scripts/faal-join.py`), 439 bound, 56
      ghazals with no تعبیر in this print (16 of those blank in the scan)
- [x] Human review of drafts 1–30: order holds (no «جابه‌جا»); 8 entries were broken and
      have been rewritten (`data/faal.json`, `scripts/faal-edit.py`)
- [ ] Second pass on those 8 (`data/review-second-pass.md`)
- [ ] Review the rest in batches (`make fal-review FROM=31 TO=60`)
- [ ] Identify the print we hold — **done 2026-12-18**: فال حافظ، انتشارات قلم، چاپ سوم
      ۱۳۷۹؛ a ~400-ghazal selection, so it can never cover 495. Find an older, complete
      witness (1940s appendix) if one is digitised; the owner has no physical copy
- [ ] Drop the remaining 21 mid-text `[نامعلوم]` gaps as their ranges are reviewed
- [ ] Mark each entry `recovered` (from the appendix) or `authored` (written by us)
- [ ] Tone guide enforced: «ای صاحب فال»، second person, 2–4 sentences, no promises,
      no modern psychology vocabulary (see [DATA.md §3](DATA.md#3-the-historical-layer-the-one-worth-having))
- [ ] Editorial pass, `reviewed: YYYY-MM-DD` per entry; nothing publishes unreviewed
- [ ] Optional: per-ghazal «بیت شاهد» — the couplet the reader's eye lands on, chosen from
      the ghazal itself, not a separate corpus

Done when: 495/495 have a reviewed text and every one has provenance.

Pilot first: ghazals 1–30, shipable and reviewable in one sitting.

---

## Phase 3 — App MVP (static-first) — `001-client`

Ships as **one door**, not a browseable divan: `/app/` is a single page where a visitor opens
a closed book, holds a نیّت in silence, draws, reads one whole ghazal with its فال, and leaves
with a share card. The unit plan is [specs/001-client/PLAN.md](../specs/001-client/PLAN.md);
this cycle comes first, and the data work continues beside it.

- [x] Astro 5 static shell at `/app/`, app tokens, fixture corpus generated from the reviewed
      pairs, local preview under the production CSP, `make verify-app` (`001-client/U0`)
- [x] Doorway: poster, tap, three chained clips (cover, dive, zoom), skip from frame one,
      reduced-motion path (`001-client/U4`)
- [x] Draw: **dynamic and URL-less** — no `/ghazal/N`, no reload, no history, no storage;
      «فال دوباره» sends the current number as `exclude` (`001-client/U5`)
- [x] The manuscript page: the supplied still used whole, the number fixed at the top of the
      white space, the verse in Mirza with every hemistich unwrapped and the type fitted per
      page (stacked by default, paired when that fits larger) — every corpus ghazal fits one
      page — the فال on its own page, and the page's controls alone on the fixed foot, with no
      caption (`001-client/U2`, changes C1–C5)
- [x] Share card: 1080×1920 PNG from a runtime template manifest at `/app/templates/`
      (`001-client/U6`, `U7`)
- [x] Corpus boundary: the fixtures adapter and the same-origin `/api/v1/draw` behind one
      contract suite; the divan is never shipped as client-side JSON (`001-client/U8`)
- [x] `/app/` serves `noindex, nofollow` while any published ghazal lacks a reviewed فال
      (`001-client/U1`, `U10`)
- [x] No cookies, no storage, no accounts, no analytics, no نیّت input (`001-client/U1`, `U5`)
- [x] Deploy: corpus check and build-mode guard, then the api, `client/dist/` → `$DEST/app/`,
      then the root sync (which excludes `/client/`, `/app/`, `/server/`, `/.venv/` and
      protects what the earlier steps published) (`001-client/U10`, `002-server/U5`)

Deliberately **not** in this phase: per-ghazal routes, crawlable ghazal pages, a growing
sitemap, per-ghazal OG images. Recorded here so the decision is not reopened by accident:
the draw is an event, not a page, and the root page keeps the search presence. Revisit only
if the corpus is reviewed end to end and the reason is worth losing the one-door silence.

**`002-server`** — the draw endpoint, its limits and its deploy
([specs/002-server/PLAN.md](../specs/002-server/PLAN.md)). Done through U5: the generated
`server/corpus.json` with its reviewed-only gate, uniform draw with `exclude`, the nginx
limits, the systemd user unit and the api → app → root deploy. Deployed and verified live on
2026-12-20 (`make verify` green, including the 26-request `429` trip). Remaining: the owner's
§8 walkthrough and the merge of `cycle/002-server`.

Done when: a first-time visitor on a 360 px screen opens the book, reads a whole ghazal with
its فال, the app is `noindex`, and `make verify-app` is green.

---

## Phase 4 — Audio

**Requirement: every poem must have an MP3 recitation.** Reading a ghazal silently is not
the product; the فال is heard as much as read.

- [ ] Rights first: commission a reader, or license a set in writing. **Do not hotlink**
      the `de.loveziba.com` files used by `kavehbc/hafez`, or `hafez.taktemp.com/music/*.mp3`
- [ ] Deliverables per ghazal: master (wav/flac, archived outside the repo) + web file
- [ ] Web format: MP3 mono 64–96 kbps ≈ 1.2–1.8 MB per ghazal (~700 MB total), Opus
      optional as a smaller alternative with MP3 fallback
- [ ] Naming: `/audio/ghazal-001.mp3` … `ghazal-495.mp3`; long cache, range requests,
      `preload="none"`, no autoplay
- [ ] Store duration in the data record; the poem text is already the transcript
- [ ] Player: native `<audio>` styled to the page, one at a time, keyboard accessible
- [ ] Do not put the audio masters in git — repo stays small, only web files ship

Done when: every published ghazal has a playable, self-hosted, licensed MP3 and the player
works with keyboard only.

---

## Phase 5 — Launch and search

The launch is not a URL change. `/` is already live, indexed and ranking, and it stays exactly
as it is; `/app/` is the product and remains `noindex, nofollow` until every published ghazal
has a reviewed فال. There are no per-ghazal pages to launch, by decision — see phase 3.

- [ ] Corpus gate: every drawable فال carries `source` and an ISO `reviewed` date; nothing
      unreviewed can be served or indexed
- [ ] Keep the root page untouched: canonical, JSON-LD `@graph`, `sitemap.xml` (one URL),
      `robots.txt` (`Allow: /` + `Sitemap:`), `og.png`, `meta robots` still `index, follow`
- [ ] `/app` answers 301 to `/app/`; the app's head keeps `noindex, nofollow`; robots and
      sitemap mention no app or ghazal URL
- [ ] No structured data for the app, and no requests to index it — a drawn فال is a private
      reading, not a page
- [ ] Extend `make verify` with the app's perimeter: `/app/` 200, the 301, the `noindex` meta,
      and the root head unchanged
- [ ] Point the root page's CTAs at `/app/` when the app is worth opening; keep the root's
      copy and keywords as they are
- [ ] Re-run the checklist in [SEO.md](SEO.md) for the root page; Lighthouse on `/` stays ≥ 95
- [ ] Watch GSC for 4 weeks: coverage of `/`, Core Web Vitals, فال queries

Open, and not decided here: whether the app is ever indexed. That needs the corpus gate met,
real crawlable content per ghazal and a deliberate loss of the one-door model — a new cycle,
not a switch.

---

## Phase 6 — Provenance hygiene

- [ ] `data/PROVENANCE.md`: per-field source, date, licence, reviewer
- [ ] Attribution visible on every page that prints a poem (Ganjoor) or a recovered فال
      (the scanned فال edition)
- [ ] `LICENSES.md` updated: fonts, text, فال texts, audio
- [ ] A short «دربارهٔ داده‌ها» note for users: what is historical, what is ours

---

## Later / maybe

- Search inside the divan (normalized text + radif filter)
- «غزل‌های هم‌قافیه» and theme browsing from Ganjoor tags
- Offline PWA (manifest and icons already exist)
- A second divination (خیام، مولوی) — only if the Hafez one is finished

## Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Editorial pass on 495 texts is slow | MVP blocked | pilot 30, ship behind a small set, expand weekly |
| OCR of the appendix is bad on 15 % | gaps in historical layer | page images, second scan, authored fill with `source: authored` |
| No licensed recitation | Phase 4 stalls | start licensing early; audio field stays `null` until real |
| Ganjoor changes numbering | broken links later | frozen snapshot + immutable slugs |
| Scope creep into a framework | loses the 100-score SEO page | static-first until it actually hurts |
