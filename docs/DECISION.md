# Which fal corpus we publish

**Decision, 2026-12-18.** Sixteen apps and the archived scan have been read. This document
says which corpus the site is built on, what the others are kept for, and why. It is
reversible at any point, because every record carries a `source` and every dump stays out of
git.

## 1. What we actually hold

`make fal-sources` prints this table from `data/import/`; `make fal-apks` regenerates the
extracts. Run both after adding an app.

| app | payload | texts | of 495 | shape | med chars | verdict |
| --- | --- | --- | --- | --- | --- | --- |
| meikade 5.1.1 | offline pack, `poem.phrase` | 493 | 100% | 1 ¶ | 255 | **base** |
| com.pasargad.falh_1 | `assets/ghazalhafez.db` | 493 | 100% | 1 ¶ | 255 | base, second copy |
| com.miroslove.falejame | `assets/Fortune.db` | 491 | 99% | 1 ¶ | 255 | base, third copy |
| net.kurdsofts.falhafez | `assets/hafez_corpus.json` | **495** | 100% | 1 ¶ | 335 | base, expanded; fills 452/460 |
| com.applover.hafez | `assets/fal.db` | 378 | 76% | 1 ¶ | 249 | abridged copy |
| com.mohssenteck.pishgo | `assets/fal.db` | 378 | 76% | 1 ¶ | 249 | abridged copy |
| com.star.falehafez | `assets/hfz.db` | 382 | 77% | 1 ¶ | 250 | abridged copy |
| com.ghazalvonlimburg.hafez | `assets/databases/Hafez.db` | 494 | 100% | 1 ¶ | 155 | independent witness |
| com.farnood.hafezfall_47 | `assets/data.db` → `tafaaol` | 495 | 100% | **6 ¶** | 1316 | independent witness |
| recovered (scan) | archive.org OCR + vision | 439, all drafted | the whole appendix | 1 ¶ | ~260 | historical layer; a ~۴۴۰-ghazal selection, not the full divan |
| com.appcreater.faal_15 | `R.string.faal1..200` | 200 | — | 1 ¶, unordered | 287 | evidence only |
| com.appcreater.faalehafez_4 | same | 200 | — | 1 ¶, unordered | 287 | evidence only |
| ir.mrfazl.eghbal_12 | `faals` table | 494 | — | fal of **Eghbal Lahori** | | wrong poet |
| air.com.arsnetworks.poems.hafez | `assets/database/hafez.db` | 0 | — | divan only | | no fal |
| kurdsofts.net.divanehafez | no corpus in package | 0 | — | labels only | | no fal |
| ir.fallhafez.cafeapps | Flutter, nothing bundled | 0 | — | runtime/API | | not in package |
| xyz.zanasoft.poem_hafez | Flutter, nothing bundled | 0 | — | runtime/API | | not in package |
| org.crcis.hafiz_2005 | 27 MB `hafiz9.db` | ? | — | SQLCipher | | deferred |

Two discoveries worth naming, because neither is visible from the store page:

- **ARS obfuscates its whole database** as `codepoint + 0x20`. Decoded, it is a divan with
  9 819 hemistiches — and no fal text at all. Cracking the cipher did not give us a corpus;
  it gave us a negative result we can state.
- **kurdsofts is a later edition of the compilation**, not a different text: 66 of its
  records are word-for-word the compilation's, the rest are the same readings expanded, and
  it is the only copy of that lineage that fills ghazals 452 and 460.

## 2. Kinship — who copied whom

The question that decides everything: are these separate witnesses, or one text shipped
seven times? `make fal-sources` answers it per ghazal number.

| pair | shared ghazals | identical | near (≥0.75) |
| --- | --- | --- | --- |
| pasargad vs miroslove | 491 | **491** | 0 |
| meikade vs pasargad | 493 | 353 | 138 |
| meikade vs miroslove | 491 | 351 | 138 |
| applover vs pishgo | 378 | **378** | 0 |
| applover vs star | 378 | 378 | 0 |
| applover vs meikade | 378 | 363 | 1 |
| star vs meikade | 382 | 363 | 1 |
| kurdsofts vs meikade | 493 | 66 | 0 |
| kurdsofts vs applover | 378 | 60 | 0 |
| limburg vs anything | 490–494 | **0** | 0 |
| hafezfall vs anything | 491–495 | **0** | 0 |
| recovered vs anything | 225–241 | **0** | 0 |
| appcreater pool vs anything | — | 0 | 0 |

Grouped by ancestor, that is **five** corpora, not thirteen:

1. **the compilation** — seven packages, **two typings**. Meikade's text (re-shipped by
   applover, pishgo, star) and Pasargad's text (re-shipped by miroslove, byte-identical in
   491 of 491 shared records). kurdsofts is the same text expanded, with the two holes
   filled.
2. **limburg** — 494 short literary readings, second person singular, 7 «شما» in the whole
   corpus, nothing shared with anyone.
3. **hafezfall** — 495 readings of six paragraphs each, keyed by intent.
4. **the recovered scan** — the historical appendix, nothing in common with any app.
5. **the appcreater pool** — 200 readings with no ghazal attached.

So the honest count is **two independent typings of the compilation plus three unrelated
witnesses** — not "six publishers agree". The seven packages are still evidence: the text
circulates, it is not one developer's invention, and two typings give us the proofread.

## 3. The decision

**The divan is built on the compilation: Meikade's 493 texts, proofread against Pasargad's
independent typing, with ghazals 452 and 460 taken from kurdsofts' expanded edition.**

Why this one:

- **Shape.** One short paragraph, median 255 characters. A فال is an answer someone reads
  once; that is the shape of an answer. hafezfall's six intent-keyed paragraphs are a
  different product and would need rewriting into a single voice — that is authorship of 495
  texts, not an import.
- **Corroboration of the right kind.** Pasargad is a second *typing* of the same text, not a
  copy of Meikade's file: 353 of 493 records are identical, 138 differ by a letter or a
  space, and the differences are not one-sided. That is exactly what two people typing the
  same source produce, and it tells us where to look (§4).
- **Cost.** 493 of 495 already exist in the right shape. The alternatives are complete but
  wrong-shaped (hafezfall), independent but a single unverifiable copy (limburg), or 49%
  complete and damaged (the scan).

What follows from it:

- **Ghazals 452 and 460** have no reading in Meikade, Pasargad or miroslove — all three ship
  the tradition's own marker, «برای این غزل هنوز تعبیری ثبت نشده». kurdsofts, an edition of
  the same compilation, has a real reading for both, in the same register and length as its
  neighbours (297 and 350 chars). We take those two, `source: imported`,
  `provenance: net.kurdsofts.falhafez`, with a `note` saying they come from the expanded
  edition. **Nothing is authored.** Writing our own two would have been a fabrication where
  a real reading of the same lineage exists.
- **limburg** is the only *independent* corpus with near-complete coverage, so it is the
  check on the compilation: where a compilation reading looks broken, limburg says whether
  the ghazal has a reading at all. It is never published — its voice (تو/شما-less, 155
  chars, evaluative) is not the compilation's.
- **hafezfall** stays a witness: it is the only source with a reading at every one of the
  495, so it is the safety net if a compilation text is ever lost. Its paragraphs are never
  split or quoted.
- **the recovered scan** stays, unpublished, as the historical layer and as the fallback if
  the compilation is ever dropped for rights reasons.
- **appcreater** is rejected as data (no ghazal link) and kept as evidence.
- **crcis** is deferred: 27 MB SQLCipher, key not a literal in `libapp.so`, so reading it
  needs a runtime hook. It is the last unopened app and it would not change the plan.

## 4. The review is a diff, not 493 readings

Meikade and Pasargad share 493 records. 283 are identical letter for letter; **210 differ**:

| kind of difference | records | who is right |
| --- | --- | --- |
| a real word («سیر» / «سیراب», a dropped clause) | 159 | decide per record |
| a missing or added space (`نداریو` / `نداری و`) | 46 | usually the spaced one |
| hamza after و (`نگوئید` / `نگویید`) | 5 | always the unhamzated form |

The space class is one-sided: **103 spots where Meikade joins two words and Pasargad does
not**, and none the other way in the 49 mechanical records — except order 1, where Pasargad
splits «مشکلاتتان» and is wrong. So neither copy is the authority; Persian orthography is.
The owner's ruling on `نگویید` (2026-12-18) is the model: the unhamzated spelling wins, and
it happens to be Pasargad's. That is one rule, not a preference for a copy.

`make fal-review-import FROM=1 TO=25` writes the sheet: the ghazal's opening couplet, the
text, the second typing, and every difference labelled `واژه` / `فاصله` / `همزه`. Reviewing
is deciding 210 small questions and skimming the 283 clean records — not reading 493 texts
blind.

`make fal-gather` writes the whole picture the other way round: `data/import/by-ghazal.json`
has one record per ghazal with every reading any app carries, copies collapsed into clusters,
and `--md 1 25` / `--html` print a dossier. Result: **every ghazal has at least three
independent families speaking** (compilation, limburg, hafezfall; the scan adds a fourth for
241 of them), so no ghazal is a lone witness. Ghazal 1 has five readings — four of them from
four unrelated lineages.

## 5. What this costs, and what it saves

- **Saved:** the 45 damaged recovered texts (21 mid-text gaps, 27 truncated tails) stop
  blocking anything. They concern only the corpus that is not published. No more scan
  repair, no more page-turn archaeology.
- **Saved:** the voice question. One corpus, one register; no ghazal 241 → 242 drop.
- **Saved:** two authored texts, because the compilation's expanded edition had them.
- **Cost, and it is the real remaining work:** 210 diffs and 283 skims, then `reviewed` dates
  on 495 records. Nothing imported is currently reviewed, so nothing imported can publish.

| | |
| --- | --- |
| reviewed | 30 of the recovered 439; 0 of the imported 495 |
| extracted and complete | 495 (493 Meikade + 2 kurdsofts) |
| to be authored | 0 |
| differences to decide | 210 records (159 word, 46 space, 5 hamza) |
| clean records to skim | 283 |
| characters to read in the review pass | ≈ 128 000 |

`data/faal.json` still holds the 241 recovered texts that were drafted first, reviewed or not. The merge into a publishable set
happens after the review pass, and `source` keeps the layers distinguishable for ever.

## 6. Rights, unchanged

The compilation belongs to whoever assembled it; none of the seven packages reports a
licence. The texts are recorded as `source: imported` with a `provenance`, never as
`recovered`, so dropping them is one filter. The packs are not in git: `data/import/` is
ignored, and every extract is regenerable from the APK (for Meikade, from the sha256 the
importer records).

## 7. An LLM's place: reviewer, not author

The obvious temptation, once four readings of every ghazal are side by side, is to have a
model read them all and write one better text. It should not, and the dossier shows why:

- **The readings are not the same genre.** The compilation gives a فال (advice addressed to
  the person who drew it). limburg gives an evaluation of the ghazal («این غزل نشانی از وصال
  نمیدهد»). hafezfall gives a verse-by-verse commentary plus branches for the intent
  («اگر نیت شما ازدواج است…»). A model asked to merge them writes a hybrid no tradition
  contains, and the reader can no longer tell what they are reading.
- **It would throw away the only thing that is actually scarce.** We have 495 real readings
  from a circulating compilation. A synthesis replaces verified text with unverified text
  and turns 128 000 characters of review into 128 000 characters of review *with no source
  to check against*.
- **Provenance collapses.** `source` would go from `imported` (droppable in one filter) to
  `synthetic`, which is derived from the same unlicensed text anyway — so it buys no legal
  safety either.

Where a model genuinely helps, and where it is used here:

1. **comparing** the typings and listing the differences in words — the review sheet already
   does it mechanically, a model only makes the reading of a 210-item list faster;
2. **flagging** a clause that looks garbled in *both* typings, which is the case no second
   copy can catch;
3. **drafting** the question a human should answer for a given record, e.g. «در هر دو نسخه
   آمده "مهیاشت"؛ درست است؟».

The verdict stays human and lands in `reviewed`. Two texts a year may need writing; 495 do
not, and an LLM is the wrong tool for the 495 either way.

This is not an opinion any more — it was tested. `docs/STYLE-TEST.md` holds the numbers: five
held-out limburg ghazals filled from the other corpora, and three scanned texts rewritten into
the compilation's voice. Two of five changed the claim rather than the wording (a hedged
reading became a promise); the scan's «ای صاحب فال» survived transfer although the compilation
never uses it; and a 155-character voice imitation cannot even be detected mechanically
(nearest-centroid on real texts is 61% for limburg). Unverifiable is unpublishable.
