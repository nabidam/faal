# Where the «تعبیر غزل» appendix actually exists — survey, 2026-12-18

Goal of the search: find printed witnesses of the فال appendix — one divination paragraph per
ghazal, addressed «ای صاحب فال» — so the historical layer could be checked against more than
one print.  This page records what was verified, what was refused, and what only a person
with a browser can open.

## 1. The witness we already have, identified

`archive.org/details/dhksmhs-01` is **not** a 1940s print.  Read off the page images:

- «دیوان خواجه شمس‌الدین محمد حافظ شیرازی … بر اساس نسخه تصحیح‌شده علامه قزوینی و دکتر
  قاسم غنی»، به کوشش محمد قاسمی، مقدمه‌ای از حمید هاشمی
- انتشارات فرهنگ قلم، تهران — **چاپ سوم زمستان ۱۳۷۹** (چاپ اول ۱۳۷۸)، ۵۶۰ ص،
  ISBN 964-6989-19-5
- 572 leaves; 602×960 px, **96 ppi**; scans of pp. 156–171 come back blank

Layout: poem page(s), then that ghazal's «تعبیر غزل» paragraph at the foot of the page.  So
the book is not a divan *plus* an appendix — every page is one ghazal and its فال.

Counts (see [DATA.md §3](DATA.md) for the measurements):

| measure | value |
| --- | --- |
| pages in the divan (pp. 51–560) | 495 |
| فال texts cut by geometry (`make fal-layout`) | **414** |
| فال texts read at a fixed crop, anchor destroyed by the OCR (`make fal-recover`) | **25** |
| fales in the print, total | **439** |
| pages with no فال | 56 — 16 blank in the scan, 40 with nothing printed |
| drafts extracted | 439, unreviewed |

A duplicate upload of the same file set exists: `archive.org/details/divan-e-hafiz_20251116`
(same `DHKSMHS_01_*` filenames; Shamela-derived PDF).  Same witness, no second typing.

## 2. The فال‌نامه in hand — یوسف صبح‌روان، گوهرکمال، ۱۳۸۴

Five phone photos in [`data/yusef_sobhravan/`](../data/yusef_sobhravan/). Read off the
شناسنامه (2nd photo):

- «فال‌نامه حافظ، به‌ضمیمه جدول فال‌نامه حافظ» — **به کوشش و تعبیر: یوسف صبح‌روان**،
  خط: **رضا ولی‌زاده**، انتشارات **گوهرکمال**، تهران، **چاپ اول ۱۳۸۴** (فیپا ۱۳۸۲)
- ۲۱۶ ص، ۸/۵×۱۲ س‌م، ۱۰ ۰۰۰ جلد، ISBN 964-94766-8-7، ۶۰۰ تومان؛ کتابخانه ملی ۲۶۴۱۲-۸۲م،
  رده PIR/5425
- One فال per page: number, the whole ghazal in nastaliq, then a **2–4 line** تعبیر

Three readable pages, and what they map to in Ganjoor numbering:

| فال no. | poem | ghazal | its تعبیر |
| --- | --- | --- | --- |
| ۱ | اگر آن ترک شیرازی | ۳ | «برای انجام امری مهم عهد یا نذری به گردن داری که قطعاً خواسته‌ات برآورده می‌شود. به راهنمایی پیران جهان‌دیده نیازمندی، از آنها پند و راهنمایی بگیر.» |
| ۸۶ | دست از طلب ندارم | ۲۳۳ | «آدم ثابت‌قدمی هستی و برای رسیدن به مقصود تا پای جان ایستاده‌ای، قطعاً به هدف می‌رسی، و خداوند تو را ناامید نخواهد کرد.» |
| ۲۱۶ | می‌خواه و گل‌افشان کن | ۴۹۵ | «ای عزیز، قدری آرام بگیر، زیاد فکر نکن، سیر آفاق و انفس کن و از امکانات موجود استفاده کن که دوران زیبایی و جوانی کوتاه است.» |

What it is, and is not:

1. **Not a new witness.** No «ای صاحب فال» address, no long paragraph: a condensed
   re-telling in the second person, 2–4 lines. Word overlap with every corpus we hold is
   ~0 (Jaccard ≤ 0.07), but the *reading* of each ghazal is the same as the compilation's —
   3: vow + the elder's advice (the poem's own couplet «پند پیر دانا»), 233: steadfastness
   → success, 495: seize what is already at hand. So: a **derivative condensation of the
   popular tradition**, authored by an astrology writer, not a copy of any text we have.
2. **The famous first poem is not an offset.** Its «فال شماره ۱» is ghazal 3 because the
   selection begins there; ۸۶ → ۲۳۳ and ۲۱۶ → ۴۹۵ both ascend, so فال number follows a
   divan-order **selection** (216 of 495), not a shifted numbering. One per page, so the
   selection is probably the ghazals that fit a 12 cm page.
3. **It fits each poem on one page, dropping what does not fit.** Ghazal 3 has nine couplets
   in Ganjoor, the page prints eight and omits «غزل گفتی و در سفتَی…»; ghazal 233 (six) and
   495 (eight) are printed whole, takhallos included. So it is space, not a rule against the
   signature.
4. **It cannot serve as the historical layer.** It is ۴۰–۵۰ years younger than the tradition
   it condenses, has no independent textual value, and covers 216 of 495 ghazals.

What it *is* worth: (a) a human-written, human-edited modern reading — a check on the tone
of our own modern layer; (b) its **جدول فال** and its 216-entry selection list say which
ghazals the popular print tradition actually uses; (c) four more photos get us both without
scanning 216 pages.

## 3. Internet Archive — 30 divans checked, one positive

Full-text searched with `archive.org/services/search/beta/page_production/`
(`user_query` phrase queries; the `sin=TXT` parameter the web UI shows is rejected by the
API).  Positive = the OCR contains «تعبیر غزل» or «صاحب فال» near a paragraph.

| item | what it is | result |
| --- | --- | --- |
| `dhksmhs-01` / `divan-e-hafiz_20251116` | فرهنگ قلم ۱۳۷۹ | **positive**, 375–377 × «صاحب فال», 388 × «تعبیر غزل» |
| `1_20191212_20191212_2142`, `25_20200411_202004` | الفهرست الموحد للمخطوطات الإیرانیة, vol. 23 | **catalogue hit**: Qom, مسجد اعظم, ms 1710 (= 2358) — a فالنامه opening «ای صاحب فال بدان و آگاه باش نیتی که در دل داری خیر است» |
| `20260303_20260303_1318` | کلیات عبید زاکانی | a فالنامه, not Hafez — rejected |
| `hafez-ghani-ghzvini` | Qazvini–Ghani divan, 1941 | 0 hits — **the 1941 edition has no فال appendix** |
| `dmsdmhs-01` | ed. Yahya Qarib | 0 |
| `divan-hafiz-1299-hijri` | lithograph, 1299 AH / 1882 | 0 |
| `20260429_20260429_1310` | 1306 SH / 1928 | 0 |
| `faqiraamiralichanna_…` | «حافظ قزوینی غنی» | 0 |
| `DivanEHafizFarsi`, `DivanEHafizBaTasheehEMuhammadQudsiFarsi`, `DivanEKuhnaEHafizFarsi`, `20260927_20260927_2353`, `20250125_20250125_1412`, `20240303_20240303_2106`, `20220422_20220422_2245`, `divan-e-hafiz_202604`, `divanehafiz`, `divanihafizshair00hafi`, `divan-hafiz-shirazi_202610`, `DivanEHafizBarAsaasENuskhahaEKhattiESadaENahumFarsi`, `DivanEHafizJildEAwwalGhazaliyat-ParvizNatelKhanlariFarsi`, `DivanEHafizMulhaqaatEGhazaliyatQasaaidMasnaviyatQataaatVaRubaiyatFarsi` | divans, Khanlari, Shamlou, 1907 print | 0 each |
| `20211104_20211104_0627`, `20260925_20260925_0208`, `hafez-odrvxoxmkt` | image-only, OCR 5–18 KB | cannot be searched; need a page-flip |

The important negative: **the Qazvini–Ghani edition itself has no فال appendix**, which
confirms the appendix in our witness is the publisher's addition.  Whatever its text is, it
came from somewhere else — that somewhere is what this survey is looking for.

One item id is truncated above: its full name embeds a private person's email address, so it
is recorded here without the personal part; the item is still findable by the prefix through
archive.org search.

## 4. Persian digital libraries — noorlib leads, left behind

**Status: dead end (2026-12-18).** Noorlib holds the same ۱۳۷۹ edition as a digital text
(`book/info/17282`, «همراه با تعبیر غزلیات»). Its page API answers without a login but hands
back the page ciphered in a field whose decoder sits in the site's JS bundle; the viewer
wants a free account and one request per page, rate-limited. Recorded for the record only —
not pursued. The catalogue ids below remain useful as a list of old prints to open with eyes.

Lithographs worth opening by hand (viewer only, no OCR, login required):

| noorlib id | print | pages | why it matters |
| --- | --- | --- | --- |
| [163807](https://noorlib.ir/book/info/163807) | لکهنو، مطبع نامی منشی نول کشور، ۱۳۲۲ق/۱۹۰۴ | 480 + **48 pp section** | a 48-page trailing section is appendix-sized; best unverified bet |
| [206358](https://noorlib.ir/book/info/206358) | تهران، چاپخانه علمی، ۱۳۱۴ش/۱۹۳۵ | 432 | closest in place and date to the assumed mid-century Tehran print |
| [163417](https://noorlib.ir/book/info/163417) | تهران، دارالطباعه استادان محمدتقی و مشهدی تقی، ۱۲۸۵ق/۱۸۶۸ | 314 | earliest candidate; would push the print tradition before 1900 |
| [164372](https://noorlib.ir/book/info/164372) | کانپور، نول کشور، ۱۳۲۰ق/۱۹۰۲ | 454 + 8 pp | Indian print, small back section |
| [163818](https://noorlib.ir/book/info/163818) | ایران، ۱۳۰۹ق/۱۸۹۱ | 306 | undated appendix presence |
| [163889](https://noorlib.ir/book/info/163889) | ایران، حدود ۱۳۰۰ق | 232 | same |
| [163811](https://noorlib.ir/book/info/163811) | شیراز، «فال حافظ» | 49 | a short فالنامه, not per-ghazal — rejected |

## 5. Image sources, market photos, social

Every picture found is a **different book**, and only one contains the appendix.

| source | what it shows | old print? | appendix? |
| --- | --- | --- | --- |
| [naskban PDF](https://i.naskban.ir/pdf/00004601/دیوان_حافظ_(چاپ_سنگی).pdf) (20 MB, 468 pp) | 1885 Lucknow lithograph; tail pages rendered | lithograph | **no** — ghazals then فهرست/کشف‌الابیات |
| [Wikimedia Commons: Nasseri-era spread](https://commons.wikimedia.org/wiki/File:دیوانی_حافظ_شیرازی_چاپ_سنگی_متعلق_به_دوران_ناصری_2014-07-09_10-26.jpg) | two-column ghazal, margin prose | lithograph | no |
| [esam.ir/item/36844536](https://esam.ir/item/36844536) (5 photos) | «چاپ سنگی بمبئی ۱۲۲۹ ه.ش» cover, spine, two spreads | lithograph | no |
| [Smithsonian CDN](https://tf-cmsv2-smithsonianmag-media.s3.amazonaws.com/filer_public/1d/15/1d15fee6-c78d-4723-b63b-ffc6cce58ce7/divanofhafez3.jpg) | illuminated opening, first ghazal | manuscript-style | no |
| [Pinterest](https://i.pinimg.com/originals/c2/5d/3b/c25d3bf67e32314badb0deacf41a5da6.jpg) | screenshot of a فال website/app | modern digital | wrong text family |
| [ganjoor thumb, 1941 page](https://i.ganjoor.net/images/hafez-ghazvinighani/thumb/0243.jpg) | 1320/1941 letterpress page, thumbnail only | 1941 | too small to read |
| Docibox catalogue (`gateway.docibox.ir/v1/search/items?q=تعبیر غزل`) | record: «دیوان حافظ … همراه با معنی و شرح لغات دشوار»، نشتا, ISBN 9786005122381, subject «فال‌گیری -- شعر» | modern print | lead, no images |

Conclusion from the images: the lithographed divans carry **no** فال appendix — they end with
كشف‌الابیات. The per-ghazal تعبیر box looks like a **20th-century addition** to the popular
print, not part of the classical divan.

## 6. Rights — the owner's ruling

The ۱۳۷۹ فرهنگ قلم text is a living edition: the Hafez verse is public domain, the تعبیر
prose as printed is the publisher's compilation. **The owner has ruled (2026-12-18) that this
project takes no license or copyright gate: the risk is accepted, and no work is blocked on
rights.** Recorded here so nobody re-opens it as a blocker. What it means in practice:

- the recovered texts may ship as the «روایت کهن» layer when they are reviewed;
- an older print is still *scholarly* nice-to-have (it would date the tradition), no longer
  a legal prerequisite;
- attribution stays honest: the source column says which print a text came from.

## 7. Blocked to scripts

| source | answer |
| --- | --- |
| HathiTrust search + catalogue | 403 Cloudflare, direct *and* through `127.0.0.1:10808` |
| Gallica (BnF) SRU | 403 |
| Library of Congress API | 403 |
| Qatar Digital Library, Cambridge Digital Library | 403 Cloudflare |
| Google Books API | 403 direct, 429 quota via proxy |
| WorldCat, `dl.nlai.ir`, `digital.aqr.ir` | live but JS/postback only |
| alketab.ir, dlbook.ir, bookgold.ir, irebooks.ir | DNS dead |
| Open Library, Wikimedia Commons | 200, nothing relevant |
| Harvard LibraryCloud | 200 only via proxy; `falnama hafiz` → 0 |

## 8. What only a person can do

1. **Qom, مسجد اعظم, ms 1710 (2358)** — the فالنامه with the Hafez-style incipit.  Read the
   full entry in vol. 23 of الفهرست الموحد (IA item `1_20191212_20191212_2142`,
   `23_djvu.txt` at the page of ms 1710) and, if it is the same text, request images.
2. **noorlib 163807** — free account, viewer, jump to the 48-page section after p. 480.
3. **noorlib 206358** — viewer, last ~50 pp. of the 1935 Tehran lithograph.
4. **noorlib 163417 / 164372** — same check on the 1868 and 1902 prints.
5. **HathiTrust / Gallica / LoC / QDL / Cambridge** — one manual phrase search each.
6. **Image-only IA divans** — flip to the last 30 pages of `20211104_20211104_0627`,
   `20260925_20260925_0208`, `hafez-odrvxoxmkt`.
7. **Ask the uploader for the master scan.** `dhksmhs-01` was uploaded by a private
   individual (reachable through the item's own uploader link on archive.org, not recorded
   here); the public PDF is a 96 dpi derivative and he may hold the original.
8. **Buy or borrow a 1330s–1340s فال divan** and shoot it flat at 300–400 dpi.  Search
   `divar.ir` / `esam.ir` for «دیوان حافظ با فال», not «چاپ سنگی».  NLAI and آستان قدس
   catalogue the genre (Docibox record above).
9. **Ask فرهنگ قلم** for permission to reproduce the ۱۳۷۹ تعبیر text — the only alternative
   if no older print turns up.

## 9. Method notes

- IA full text: `GET https://archive.org/services/search/beta/page_production/?user_query=<phrase>&hits_per_page=100&page=1&service_backend=fts`.
  `sin=TXT` → 400.  `archive.org/search?query=…&sin=TXT` is JS-only.
- Proxy: `curl -x http://127.0.0.1:10808 …` works for Play/APKPure and Harvard; Cloudflare
  sites above refuse it too.
- Nothing here is a second *witness* of the text yet.  The ۱۳۷۹ print and its duplicate are
  one physical copy; every other candidate needs eyes.
