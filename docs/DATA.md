# Data — text, فال and audio sources

What the real app can be built from, what each source actually contains, and what we are
allowed to ship. Everything below was verified by fetching the sources directly (December
2026). Nothing here is committed as data yet — this is the survey and the decision.

## Short version

| Layer | Source | Status |
| --- | --- | --- |
| Poem text (495 غزل + ۱۹۷ قطعه/رباعی/قصیده/منتسب) | `ganjoor/ganjoor-data` | **use it** — structured, public domain, attribute Ganjoor |
| Historical فال register («ای صاحب فال») | Qazvini–Ghani reprint, scanned appendix | **mine it** — 238 of 495 recovered from OCR, needs correction |
| Modern فال corpora on other sites | taktemp, kavehbc, fardayetaze, alamto, hafez.it | **reference only** — no license, and each is a rewrite/AI layer |
| Audio (دکلمه) | none licensable found | **produce or license our own** |

## 1. Poem text — Ganjoor

`https://github.com/ganjoor/ganjoor-data` (274★, generated 2026-12-13, 248 poets /
140 064 poems total). Served as a static API over jsDelivr, CORS enabled, no server.

Hafez subtree, measured:

| Collection | Poems |
| --- | --- |
| غزلیات | **495** |
| قطعات | 34 |
| رباعیات | 42 |
| قصاید | 3 |
| اشعار منتسب | 118 |

Per-poem JSON (`poets/hafez/ghazal/sh1.json`):

```json
{
  "Id": 24, "CatId": 24, "Title": "غزل شمارهٔ ۱",
  "FullTitle": "حافظ » غزلیات » غزل شمارهٔ ۱", "FullUrl": "/hafez/ghazal/sh1",
  "RhymeLetters": "لها",
  "SourceName": "ویکی‌درج", "SourceUrlSlug": "wikidorj",
  "PoemSummary": "…",
  "Metre": { "Id": 8, "Rhythm": "فاعلاتن فاعلاتن فاعلاتن فاعلن (رمل مثمن محذوف)" },
  "Sections": [ { "Index": 0, "Number": 1, "SectionType": "WholePoem",
                  "VerseType": "First", "PlainText": "…" } ],
  "Verses": [ { "VOrder": 1, "Position": "Right", "Text": "اَلا یا اَیُّهَا السّاقی!…",
                "CoupletIndex": 0, "SectionIndex1": 0, "CoupletSummary": null } ],
  "LiteraryTags": [ … ]
}
```

Useful properties:

- **مصراع-level split** (`Verses`, `Position` = Right/Left) — no guessing where the بیت breaks.
- **Metre and radif** on every poem — needed for correct line setting and later for search.
- **Section structure** — some غزلها are multi-part; do not flatten blindly.
- **Fully vowelled text** in every sample (ش۱, ۱۲, ۱۰۰, ۲۵۰, ۴۰۰, ۴۹۵) — keep the vowelled
  form as `text_vocalized` and derive a plain form; never publish only the vowelled one
  (it reads heavy at body size), and never throw it away (it is the recitation/metre check).

Caveats:

- **No LICENSE file** in the data repo. The poetry is public domain (Hafez, d. 1390); the
  compilation is Ganjoor's. Attribute and link back to `ganjoor.net`, and don't relicense
  their packaging as ours.
- Every sampled poem carries `SourceName: ویکیدرج` — one community transcription, not a
  critical edition. Verse counts vary (10–50 مصراع, modal ~14–16). Spot-check against the
  Qazvini–Ghani scan before publishing a ghazal we care about.
- Orthography is inconsistent between poems (`می‌دارد` / `می دارد`, `کاخر` / `کآخر`,
  `!` inside hemistiches). Normalize once, in a pipeline, not by hand.
- Repo is ~1.07 GB. Fetch only `poets/hafez/**`: per-file via
  `https://cdn.jsdelivr.net/gh/ganjoor/ganjoor-data@<commit-sha>/…`, or a sparse checkout.
  **Pin a commit SHA, never `@main`** (jsDelivr edge cache lags up to ~7 days).

## 2. فال corpora — what exists and what it really is

We checked every site the owner listed plus the GitHub/PyPI packages. Six distinct text
families exist; they do not agree with each other, and none declares a source.

| Where | Coverage | Length | Register | License |
| --- | --- | --- | --- | --- |
| **فال حافظ, فرهنگ قلم ۱۳۷۹** (archive.org `dhksmhs-01`) | 393 «تعبیر غزل» headers; all drafted | median 352 chars | **«ای صاحب فال…»** — the historical one | 1999/2001 Tehran edition; rights risk accepted by the owner, see [SOURCES.md §6](SOURCES.md) |
| **فال‌نامه حافظ, گوهرکمال ۱۳۸۴** (`data/yusef_sobhravan/`) | 216 in the print, 3 read | 2–4 lines | condensed second-person reading, no «ای صاحب فال» | modern authored; see [SOURCES.md §2](SOURCES.md) |
| `kavehbc/hafez` (PyPI `hafez`) | 495 main + 483 alt | median 257 (139–400) | short, colloquial, "مشکلات تان بزودی حل خواهد شد" | MIT code, **data provenance unknown** |
| `hafez.taktemp.com/fal-N.html` | 268 (ids 1–280; missing 111,112,116,122,141,142,241–245,252) | 177–516 | 3 registers mixed: «ای عزیز»، «خواننده مهربان»، «این فال بیانگر…» | none |
| `fardayetaze.ir/api/hafez-api.php` | 495 (`{"rand","desc","shahed","secondary"}`) | ~300 | "برای رسیدن به نیتی که در سر داری…" | none |
| `hafez.it/tabir/` | 495, random each load | ~200 | colloquial, typos ("لاز است") | none |
| `amirmarandidev/fal-hafez-json` | 200 only, titled («صبح روز افزون»…) | ~434 | «ای صاحب فال» formula, modernized | none |

Two things this table settles:

1. **`kavehbc` is not the historical text.** Its main set is a short paraphrase; its
   `alt_interpretation` set is the one **alamto.com** prints verbatim on
   `/hafez/divan/hafiz-sonnet-1` — proof that the two share one upstream, and that upstream
   is not Qazvini.
2. **Nobody has the 495 historical texts in clean digital form.** `taktemp` rewords them
   («ای عزیز» for «ای صاحب فال»), `fardayetaze` generates its own, `hafez.it` writes
   throwaway colloquial lines. `taktemp` additionally bolts on clearly generated sections —
   «بیت الهام‌بخش»، «راهنمایی عملی امروز»، «پیام احساسی و عاطفی»، «پیام معنوی»،
   «نتیجه نهایی» — uniform in structure and modern-psychology in tone.

## 3. The historical layer (the one worth having)

The «تعبیر غزل» appendix is the register the owner means: formulaic address, rhymed prose,
and a fixed vocabulary. Example, OCR-cleaned:

> ای صاحب فال، کاری را که در نظر داری و در پیش گرفته‌ای کاری بسیار دشوار است؛ البته
> غیرممکن نیست. اما رسیدن تو به هدف احتیاج به تلاش و ازخودگذشتگی دارد… لذا عزم خود را
> جزم نما و یا از خیر آن بگذر، و یا با توکل به قدرت خداوند به راهت ادامه بده.

Concrete markers to keep in our own writing:

- opener: **ای صاحب فال** (or no opener — never «ای عزیز»، never «کاربر گرامی»)
- second person singular, present tense, direct address
- vocabulary: بخت، اقبال، دولت، کام، کامرانی، مراد، وصل، هجر، ملامت، صبر، توکل، تدبیر،
  صلاح، مصلحت، عاقبت، عنایت
- close with a conditional or a caution, not with a promise
- rhythm: 2–4 sentences, semicolons and «لذا/بدان که/چون» allowed; no bullet lists, no
  headings, no emoji
- **avoid:** انرژی، کائنات، روان‌شناسی، «بیایید»، exclamation marks, guaranteed outcomes

**Which book we actually hold (identified 2026-12-18 from the page images).** Not a 1940s
print and not Qazvini–Ghani's own edition. The front matter reads: «دیوان خواجه شمس‌الدین
محمد حافظ شیرازی … بر اساس نسخه تصحیح‌شده علامه قزوینی و دکتر قاسم غنی»، به کوشش محمد
قاسمی، انتشارات فرهنگ قلم، تهران، چاپ سوم زمستان ۱۳۷۹ (چاپ اول ۱۳۷۸)، ۵۶۰ ص،
ISBN 964-6989-19-5. So the *poetry* follows Qazvini–Ghani, while the فال appendix is the
publisher's addition — the old appendix, reprinted in a modern naskh typesetting. The
archive.org title («محمد قزوینی و قاسم غنی») is the uploader's description, not the imprint.

Structure, measured on `DHKSMHS_01_djvu.xml` (572 leaves, 602×960 px, 96 ppi):

- pp. 1–49 introduction; the دیوان starts p. 51 and ends p. 560.
- The appendix is **not** a section: the book interleaves poem → فال, each ghazal's poem
  page(s) followed by its «تعبیر غزل» paragraph, long ghazals taking two pages.
- **439 فال texts** exist in the print, in two passes:

  1. `scripts/faal-layout.py` (`make fal-layout` → `data/import/scan-layout.json`) cuts the
     فال as the last block of the page, from the «تعبیر غزل» / «صاحب فال» anchor down to the
     folio, using the word boxes in `_djvu.xml`. **414 leaves.**
  2. `scripts/faal-recover.py` (`make fal-recover` → `data/import/scan-recover.json`) reads
     the 65 leaves where the 96 ppi OCR saw no heading at all — on those pages it read
     nothing above the middle — at a fixed crop of the page bottom, and keeps only a clean
     paragraph. **25 more.**

  Median 260 chars. 16 consecutive leaves (156–171) are blank in the scan. The older
  text-stream cutter (`faal-pages.py`) found 407 and truncated 91 paragraphs where the OCR
  ran into the next poem; the geometric cut leaves 5 without a final stop and 16 with a
  `[نامعلوم]`.
- So the print has **439 fāls for a 495-ghazal divan**, and every one of them is bound to its
  ghazal (see below).

The rest of the survey — 30 archive.org divans checked, five noorlib lithographs, one Qom
manuscript lead — is in [SOURCES.md](SOURCES.md).

**Rights: no gate.** The ۱۳۷۹ edition is a living publication and its تعبیر prose belongs to
the publisher. The owner has accepted that risk (2026-12-18): nothing here is blocked on
copyright, and the recovered layer may ship once reviewed. See [SOURCES.md §6](SOURCES.md).
An older print is still wanted, but as scholarship that would date the tradition, not as
permission.

**The join is settled: `ghazal = leaf − 49`.** The edition prints one ghazal per page, leaf
50 is ghazal 1 and leaf 544 is ghazal 495. That is arithmetically forced — leaves 50–544 are
exactly 495 leaves for 495 ghazals, and the only blank run is 16 whole leaves — and it was
confirmed by reading the matla above the فال with a vision model and matching it against the
corpus: 50→1, 51→2, 52→3, 56→7, 66→17, 100→51, 123→74, 150→101, 172→123, 250→201, 300→251,
544→495, every one exact. `scripts/faal-identify.py` is that checker and can be re-run.

Two things it settles:

- **The printed number in the corner is the edition's own count, not the corpus number** —
  it counts in Qazvini–Ghani order. Leaf 58 prints ۹ and carries a ghazal the corpus numbers
  34. So the binding is by position and the printed digit is ignored.
- **The one disagreeing read** (leaf 58 → 34) is not evidence against the arithmetic: three
  of its neighbours returned a remembered Hafez line instead of reading the page, so a single
  read is never authoritative. Nastaliq at 96 ppi sits at the edge of what the model can read.

**The print is an independent recension.** Its فال prose shares no text with any of the ten
app corpora: 8-gram containment is 0.07–0.10 against every extract, which is chance level, and
no long phrase is shared. So this is not the appendix Meikade and Pasargad carry in a
different typing — it is a separate text of the same tradition, and it exists nowhere else in
what we hold.

**56 ghazals have no تعبیر in this print**: ghazals 107–122, lost to the 16 blank leaves, and
40 others printed without one. Those can only come from somewhere else, and must say so.

Feasibility of extraction (measured on `DHKSMHS_01_djvu.txt`, 525 KB):

- text-stream segments 200–734 chars, median 352; noise 0.10–0.19 on every segment
- geometry-cut blocks: median 264 chars, noise 0.068 (the anchors are exact, so no poem
  lines leak into the paragraph)
- the vision read of the block, which is what ships: median 260 chars, every heading gone,
  16 `[نامعلوم]`; three leaves (ghazals 133, 486, 490) are flagged `doubt` because the model
  would not settle on their opening words
- poem text in the same OCR is garbage (Arabic-script OCR on a small, nastaliq-printed
  reprint); the **prose** is readable but noisy: `»` for `،`, `ہ` for `ه`, `ے` for `ی`,
  `عرم` for `عزم`.
- second scan exists (an IA item whose id embeds the uploader's address, abbreviated
  `faqiraamiralichanna_…`) plus a 2022 McGill
  edition (`McGillLibrary-isl_ghazal-ha-yi-hafiz-shirazi-PK6465D522022-25010`) — worth
  comparing page images before doing 495 manual corrections.

So the honest plan is **recover + rewrite, not copy**: take the ur-text per ghazal where
the OCR is clean, correct it, fill the rest in the same voice, and mark each entry
`source: recovered|authored`.

## 4. Snapshot and drafts — current state

> **Superseded in part (2026-12-18).** The divan is no longer going to be built on the
> recovered scan. Sixteen Android apps were read, and the corpus we publish is the modern
> compilation that Meikade and Pasargad both carry in two independent typings, with ghazals
> 452 and 460 taken from kurdsofts' expanded edition of the same compilation. The decision,
> the survey table and the numbers are in [DECISION.md](DECISION.md). Everything below about
> the recovered texts still holds — they are the historical layer and the fallback — but the
> plan in the last paragraph of this section is no longer the plan.

**Text snapshot is built.** `data/hafez.json` + `data/meta.json`, generated by
`scripts/build-data.py` from `ganjoor/ganjoor-data@0a5a4da`
(`0a5a4da0d1b57e635750e869a347506bf093a602`):

| | |
| --- | --- |
| poems | **692** (495 غزل، 34 قطعه، 42 رباعی، 3 قصیده، 118 منتسب) |
| hemistiches | 10 369 |
| ghazal couplets | min 5, median 8, max 25 |
| missing metre | 64 poems (kept, flagged) |
| format | `text_vocalized` (as Ganjoor prints it) + `text_plain` (diacritics stripped, Persian letter forms) |
| rebuild | `make data` — reproducible, pinned, network only |

**439 فال drafts exist** (`data/faal-draft.json`), one per ghazal, each carrying the printed
`page` and how it was read (`vision`, `vision-offset`, or `ocr` as a fallback). They are
**not reviewed**. Median 260 chars, 380 of them open with «ای صاحب فال»; 16 carry
`[نامعلوم]`. The older 393-entry set is kept as `data/import/faal-draft-stream.json` for
comparison.

`scripts/faal-edit.py` turns the draft into the publishable set, `data/faal.json`
(median 259 chars). It is the only file that carries hand edits, so the draft can always be
regenerated without losing them. **Fal 1–30 are reviewed** (`reviewed: 2026-12-17`); the
owner read them against the ghazals and reported no «جابه‌جا», which is the first real
evidence that the assumed 1:1 order holds.

What the editorial pass may and may not do — this is the rule for every later batch:

- **may** repair orthography and grammar, punctuate, and drop a clause the scan destroyed;
- **may not** add imagery, interpretation, advice or a new sentence in the source's voice;
- every cut is recorded in the record's `note`, so a better scan can put it back;
- a genuinely lost word stays `[نامعلوم]` until the page can be read.

Current state of `data/faal.json`: **439 entries**, median 260 chars, 30 reviewed, none
edited by hand any more.

### Reviewing in the console

`make fal-review-app` serves a local console (`review/`, `127.0.0.1:8765`) — the printed فال
block at 2× beside the transcription, already in an editable field. One button, «ثبت و بعدی»,
saves: if the text still says what the dataset says it is an `approve`, if it was changed it
is an `edit`; `skip` and `برگرداندن` sit next to it. The poem itself is not shown — the
review is of the فال, and the bayts only take the width the text needs.

The console listens on the LAN by default and prints the address to open on a phone
(`--no-lan` keeps it on localhost). The page image is a tap away at full size, and the
verdict buttons are pinned to the bottom edge for one-handed use.

Every action goes to
`data/review-decisions.json`, and that file is the record of the human pass. `make fal` folds it in: `approve` dates the
record, `edit` replaces the text and dates it, `skip` clears the date. The console itself
never writes `data/faal.json`; it is served from `review/`, which `scripts/deploy.sh`
excludes along with `scripts/`.

The 30 dates above were given to the older OCR text, not to the vision transcripts now in
the draft, so they are provisional until the console records a decision on the same entry —
the console shows those records as «تاریخ بازبینی کهنه».

The console also lists **words where the vision read and the OCR disagree**
(`scripts/faal-conflicts.py`: both texts folded to one orthography, diffed, differences
mapped back to words). An entry is a word to look at on the page, not a defect — either
reading can be wrong. This exists because the first ten reviews showed the failure mode:
the OCR had the right word and the vision pass replaced it (`پاکی → باکی`,
`جستی → جنتی`, `برابرت → برابر`). Those are single-glyph misreads; a language model cannot
repair them from the text — it "fixes" idiom instead and can invert a clause (one test
turned «نداری» into «داری»). `make fal-conflicts` prints the same list, worst records first.

Known limits of that draft:

- **The binding is positional, not thematic.** A model asked to match فال↔غزل by theme was
  useless (generic texts; 35/241 agreed with order, 91 answered "none") and no فال quotes a
  hemistich, so there is no internal anchor. `ghazal = leaf − 49` is the anchor (above).
- **The print carries no fal for 56 ghazals** (16 blank leaves + 40 not printed). The
  appendix therefore cannot cover 495 from this witness alone.
- **Three transcripts are doubtful** (ghazals 133, 486, 490, flagged `doubt`): on those pages
  the model read the opening words differently on each attempt — «ای صاحب فال» coming out as
  «ز صاحب فال» or «... سایه فال». The body of each is stable; only the first words are not.
- **16 entries carry `[نامعلوم]`**, all mid-text, all short. Five entries end without the
  print's final stop. Both are transcription limits, not losses: the page image is legible,
  the model just refused those words.

**Next, in order:** (a) review the imported texts against the second typing
(`make fal-review-import FROM=1 TO=25` writes the sheet; 210 records differ once orthography
is normalised, 283 are clean) — see [DECISION.md](DECISION.md) §4; (b) publish the 495 with
`source` and `reviewed` on every record. Nothing is authored any more: kurdsofts, an edition
of the same compilation, has real readings for 452 and 460. The recovered scan is no longer
on the critical path: its 45 damaged entries concern only the unpublishable corpus, so no
further scan repair is needed unless the import is ever dropped.

## 5. Tooling we use

Both internal, both reached over an SSH tunnel; neither is needed at runtime.

- **OCR**: dots.ocr behind a small FastAPI service, `POST /ocr` with a multipart `file`
  (image or PDF), `?include_images=false` to keep responses small. Measured: **~2 s per
  page**, and the Persian quality is excellent *when the scan is good* — a 2022 McGill
  reprint at ~200 dpi came back clean. On our 640 px appendix scan it hallucinates
  (a page of the divan came back as «دیوان حاتم»), so it is not a rescue for bad scans.
- **Text repair / judging**: an OpenAI-compatible vLLM endpoint. This model is a thinker;
  the repair calls must pass `chat_template_kwargs: {"thinking": false}` or the whole token
  budget goes to `reasoning` and `content` comes back `null`.
- Configuration is via environment, never committed:
  `FAAL_LLM_URL`, `FAAL_LLM_MODEL` (defaults `http://127.0.0.1:30000/v1`, `/models/deep`).

## 6. Decision

1. **Text:** Ganjoor, pinned snapshot, normalized, two variants (vocalized/plain).
2. **فال:** our own 495 entries in the historical register, seeded from the Qazvini–Ghani
   appendix and from `PoemSummary`/tags for imagery, reviewed by a human. No copying from
   taktemp/kavehbc/alamto/fardayetaze — not because they'd sue a personal project, but
   because they are rewrites of the thing we can get from the source itself.
3. **Audio:** no licensable set exists. Produce or license, then self-host (see
   [ROADMAP.md](ROADMAP.md#phase-4--audio)).

## 7. Wire contract (what the client consumes)

The app does not read `data/hafez.json` or `data/faal.json` directly. It speaks one JSON
contract — the frozen wire shape in
[specs/001-client/PLAN.md § 4](../specs/001-client/PLAN.md) — served in production by the
draw endpoint in `server/` (`002-server`), and in the suites and the fixtures build from
generated fixtures: `scripts/app_fixtures.py` (`make app-fixtures`) writes
`client/src/fixtures/corpus.json` from the snapshots above. One draw response is:

```http
GET /api/v1/draw?exclude=12
200 application/json
Cache-Control: no-store
```

```json
{
  "schema": 1,
  "corpus": "2026-12-19",
  "ghazal": {
    "number": 12,
    "title": null,
    "metre": "فاعلاتن فاعلاتن فاعلاتن فاعلن",
    "couplets": [{ "first": "…", "second": "…" }],
    "attribution": { "edition": "ganjoor-495", "url": "https://ganjoor.net/hafez/ghazal/sh12" }
  },
  "faal": { "text": "ای صاحب فال، …", "source": "recovered", "reviewed": "2026-12-19" }
}
```

What that contract settles, and what it forbids:

- **`ghazal.number` is the identity** — there is no `id`, `slug`, `radif` or `qafie` on the
  wire. `title` may be `null`; the UI renders «غزل شمارهٔ ۱۲» from the number, because Persian
  digits are a rendering concern and are never stored.
- **`couplets` is never empty** and is already paired right/left (`first`, `second`). The
  reader never sees a hemistich half.
- **`faal.reviewed` gates publication.** It is an ISO date or the contract is violated; a
  record without one is not generated, not served, not rendered.
- **`faal.source` is `recovered` or `authored`** — nothing else, no free text.
- **Provenance is exactly two fields**: `attribution.edition` and `attribution.url` (printed as
  «متن از گنجور» plus a link). The larger `provenance` block this file used to propose does not
  exist on the wire; the sources stay here in `DATA.md`, not in the payload.
- **No `audio` field yet.** Audio stays parked until a licensed set exists (phase 4); a
  contract field for it would be a promise the product cannot keep.
- **The divan is never bundled.** The client holds the generated fixture records only; a draw
  arrives from the endpoint (or the fixtures adapter), never as shipped JavaScript.
- **`exclude` is the redraw.** `GET /api/v1/draw?exclude=12` must not return ghazal 12, which
  is what makes «فال دوباره» a different فال without a URL change.

Fixture conventions in this cycle: the generated file pairs fal order *n* with ghazal *n* for
the reviewed batch (orders 1–30) on the owner's decision of 2026-12-19;
`data/faal-align.json` is not consulted, because the align file is an open investigation, not
a published mapping.

## 8. Attribution we owe

- Ganjoor — «متن غزلیات از گنجور» + link on every page that prints a poem.
- Qazvini–Ghani — «به اهتمام محمد قزوینی و قاسم غنی» where a فال text is recovered.
- Hafez — public domain, no permission needed, credit anyway.

## 9. Open questions

1. Which numbering do we publish — Ganjoor's 495, or the Qazvini–Ghani order? They are not
   identical in every edition; pick one and freeze it in the snapshot.
2. Is the فال appendix in the 1940s edition older than the print (i.e. a lithograph
   transcription)? Decides whether we call our text «بازنویسی» or «تصحیح».
3. 495 entries at 2–4 sentences — who reviews? Owner editorial pass is the bottleneck.
4. Audio: commission a reader (495 × ~3 min) or license an existing set? Cost drives the
   roadmap.
