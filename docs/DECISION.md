# Which fal corpus we publish

**Decision, 2026-12-17.** Six apps and the archived scan have been read; this is the corpus
we build the site on, and why the others are not. Reversible at any point, because every
record carries a `source` and every dump stays out of git.

## 1. What we actually hold

`make fal-sources` prints this table from `data/import/`; run it after any new app.

| source | texts | of 495 | shape | len (min/med/max) | «ای صاحب» | «شما» |
| --- | --- | --- | --- | --- | --- | --- |
| recovered (scan) | 241 | 49% | 1 ¶ | 35 / 259 / 611 | 229 | 24 |
| meikade-5.1.1 | 493 | 100% | 1 ¶ | 137 / 255 / 395 | 0 | 307 |
| pasargad-falh-1 | 493 | 100% | 1 ¶ | 137 / 255 / 395 | 0 | 309 |
| hafezfall-47 | **495** | 100% | 6 ¶ | 497 / 1316 / 1852 | 0 | 3156 |
| appcreater `faal` | 200 | — | 1 ¶, unordered | 205 / 287 / 391 | 0 | 44 |
| appcreater `faalehafez` | 200 | — | 1 ¶, unordered | 205 / 287 / 391 | 0 | 44 |
| eghbal-12 | 494 | — | not Hafez | | | |
| crcis-hafiz-2005 | ? | ? | SQLCipher, not opened | | | |

Kinship — the part that matters, because it is evidence no licence screen gives:

| pair | shared ghazals | identical | near-identical |
| --- | --- | --- | --- |
| Meikade vs Pasargad | 493 | 353 | 138 |
| Meikade vs hafezfall | 491 | 0 | 0 |
| Meikade vs recovered | 241 | 0 | 0 |
| hafezfall vs recovered | 239 | 0 | 0 |
| appcreater pools vs everything | — | 0 | 0 |

Four unrelated witnesses, one duplicated one:

1. **the modern compilation** — Meikade and Pasargad carry the same text (353 byte-identical
   after normalisation, the other 138 differing by a letter or two). Two independent
   publishers, one ancestor. 493 of 495 with a real reading.
2. **hafezfall** — nothing in common with any of them; a different product: six paragraphs
   keyed by intent («اگر نیت شما ازدواج است…»). The only source with all 495.
3. **the recovered scan** — the historical appendix, nothing in common with either.
4. **appcreater** — a 200-item pool with no ghazal attached at all; the app shows one at
   random, so there is no way to say which ghazal a reading belongs to. 160 of its 200 texts
   are identical across the two appcreater apps, so it is one more circulating text, not data
   we can use.

## 2. The decision

**The divan is built on the modern compilation: Meikade's 493 texts, with ghazals 452 and
460 written by us.**

Why that one:

- **Shape.** It is one short paragraph, median 255 characters. A فال is an answer someone
  reads once; that is the shape of the answer. hafezfall's six intent-keyed paragraphs are a
  different product and would need rewriting into a single voice — that is authorship of 495
  texts, not an import.
- **Corroboration.** Pasargad, a different developer, ships the same corpus. That turns "a
  text one app happens to have" into "a text the tradition circulates", and it gives us a
  second copy to proofread against: the 140 records where the two copies disagree are
  exactly the records that need a human eye, and nowhere else does.
- **Cost.** 493 of 495 already exist in the right shape. The alternative (hafezfall) is
  complete but needs a rewrite; the alternative (the scan) is 49% complete and 45 texts are
  damaged.

What follows from it:

- **452 and 460** have no reading in the compilation — both apps ship the same placeholder,
  «برای این غزل هنوز تعبیری ثبت نشده». We write those two ourselves, in the same register,
  and mark them `source: authored`. Two records is a review, not a rewrite.
- **hafezfall** stays as an independent witness in `data/import/`, never published. Its 452
  and 460 texts exist, but they are one paragraph lifted out of a six-paragraph structured
  reading; publishing them beside single paragraphs would misquote the source and mix two
  voices for the sake of two records.
- **The recovered scan** stays, unpublished, as the historical layer and as the fallback if
  the modern corpus is ever dropped for rights reasons. Nothing in this decision deletes it.
- **appcreater** is rejected as data (no ghazal link) and kept as evidence.
- **crcis** is deferred: its 27 MB SQLite is SQLCipher-encrypted and the key is not a literal
  in the APK, so reading it needs a runtime hook. It is the only remaining source that could
  confirm or contradict the above, and it changes nothing about the plan.

## 3. What this decision costs, and what it saves

The decision to publish one corpus and not blend two did most of the remaining work:

- **Saved:** the 45 damaged recovered texts (21 mid-text gaps, 27 truncated tails) stop
  blocking anything. Every one of them is ghazal 32 or higher, so they concern only the
  corpus we are not publishing. No more scan repair, no more page-turn archaeology.
- **Saved:** the voice question. With one corpus there is no ghazal 241 → 242 register drop.
- **Cost, and it is the real remaining work:** 493 texts have been read by nobody. `reviewed`
  is `null` on all of them. `make fal-review-import FROM=1 TO=25` writes the sheet: each text
  with its Pasargad twin and the differences spelled out, so the reviewer decides a diff
  instead of reading blind. First batch of 25 is the place to start.

## 4. Where the texts stand now

| | |
| --- | --- |
| reviewed | 30 of the recovered 241; 0 of the imported 493 |
| extracted and complete | 493 |
| to be authored | 2 (452, 460) |
| to be reviewed | 493 + 2 |
| characters to read in the review pass | ≈ 128 000 |

`data/faal.json` still holds only the 241 recovered texts. The merge into a publishable set
happens after the review pass, and `source` keeps the two corpora distinguishable for ever.

## 5. Rights, unchanged

The compilation belongs to whoever assembled it; the owner reports no licence in the app. The
texts are recorded as `source: imported` with `provenance: meikade-5.1.1`, never as
`recovered`, so dropping them is one filter. The pack is not in git: `data/import/` is
ignored, and the extract is regenerable from the sha256 the importer records.
