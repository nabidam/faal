# Can a model hold a corpus's voice? — test, 2026-12-18

The question this answers: if we pick one corpus's style, can a model write the missing
texts in that style from the other corpora, well enough to publish? And the second question:
can the scanned appendix be rewritten into the compilation's voice?

Method and numbers here; the full side-by-sides are local only (`data/import/style-test.json`,
`make fal-style-test`) because they contain the apps' text and this repository is public.

## Method

Model: `deepseek-4.1-flash` on the local vLLM (`:40004`), reasoning on (`reasoning_effort:
high`, `chat_template_kwargs: {thinking: true}`). `scripts/faal-style-test.py`.

Target style: **limburg** — the corpus furthest from the others in every measure (median 155
chars, singular address, 7 «شما» in 494 texts), so imitating it is a hard test, not an easy
one. Five ghazals held out; the real text never enters the prompt.

| arm | prompt contains | tests |
| --- | --- | --- |
| `wit` | 6 style exemplars + the ghazal + the other corpora's readings | the actual proposal |
| `ctrl` | 6 style exemplars + the ghazal | does the witnesses' presence change anything |
| `xfer` | a scanned text + 6 target-style exemplars | scan → compilation voice |

## Result 1: the style cannot be verified

Nearest-centroid (40 Persian function words, cosine) on **real** texts, as an upper bound:

| corpus | correctly attributed |
| --- | --- |
| hafezfall | 93% |
| recovered scan | 63% |
| limburg | **61%** |
| meikade | 58% |

Four classes, so chance is 25%: the metric works, barely, and only because hafezfall is six
paragraphs long. At 155–255 characters a function-word profile cannot separate one fal corpus
from another. The generated limburg imitations scored 3/5 nearest-limburg — **indistinguishable
from the metric's own error rate**.

That is the finding that matters more than any score: there is no mechanical test that says
"this text is in limburg's voice". A 150-character stylistic imitation cannot be verified. So
it cannot be published as "the same voice" — not because it is certainly wrong, but because
nothing can tell us it is right.

## Result 2: the content drifts, and it drifts towards certainty

Five held-out limburg texts, witnesses supplied, style exemplars supplied:

| ghazal | real text says | imitation says | verdict |
| --- | --- | --- | --- |
| 166 | your fal is excellent, the wait ends | same, with more ceremony | held |
| 249 | good news after a long wait | same + «نذرت را ادا کن» | held, padded |
| 83 | we all err — forgive *them* | be sorry for *your* fault, atone | subject shifted |
| 331 | you have sworn not to give up; **all that remains is hope** | **your wish will be granted** | hedging → promise |
| 413 | it takes time; take refuge in small joys | ask trusted friends, keep your secret | different advice |

Length: median 188 chars against the corpus's 156 (+21%). The `ctrl` arm, with no witnesses,
came out at 163 (+4%) — so the witnesses *inflate* it: the model pulls towards the
compilation's length while claiming limburg's register.

Two failures are not stylistic. Ghazal 331's real reading is deliberately unresolved («میماند
امید که…»); the imitation resolves it. Ghazal 83's real reading asks the querent to forgive
others; the imitation asks them to atone. A فال that hedges is doing something a فال that
promises is not, and a model asked to be helpful will always choose the promise.

## Result 3: rewriting the scan into the compilation's voice

Three scanned texts, target = compilation register.

- **Content kept**: character ratio 0.65, 0.91, 0.31 (mean 0.66). The 0.31 case lost the
  diviner's own reasoning — «نمی‌دانم … و اگر تصمیم‌گیری با من بود» — which is the most
  characteristic thing in the whole scan.
- **The signature does not transfer**: all three keep «ای صاحب فال», a phrase the compilation
  uses **0 times in 493 texts**. The output is neither the scan nor the compilation.
- **Person drift**: in the 0.31 case the diviner's first person («میکردم») comes back as
  second person («میکردی») — the voice the transfer was supposed to preserve is exactly what
  broke.

## What this settles

1. **Filling a gap in style X from other corpora is not publishable.** 2 of 5 changed the
   claim, not just the wording, and the style cannot be verified even when it looks right.
2. **The scan cannot be converted into the compilation's voice** without losing what makes it
   the scan: its self-voice, its address, its hedges.
3. **A model's legitimate place is upstream of the text**: comparing the two typings, naming
   the difference, flagging a clause that is broken in both, and proposing the question a
   human should answer. That keeps every published character traceable to a source.

Which leaves the design in `docs/DECISION.md`: one real corpus published (the compilation,
495/495), the scan kept verbatim as a second layer where it exists (241), and no invented
text anywhere. If the site is ever to speak in the scan's voice for all 495, that is a
decision to write 495 texts, not to fill 254 — and it should be labelled as such on the page,
not just in the JSON.
