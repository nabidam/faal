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
| `تعبیر غزل` headings the OCR sees | 393 |
| pages with a فال by heading or «صاحب فال» anchor (`make fal-pages`) | 407 |
| pages in the divan (pp. 51–560) | 495 |
| pages with no فال (16 of them blank in the scan) | 86 |
| drafts extracted so far | 241 (first 249 فال pages, in order) |

A duplicate upload of the same file set exists: `archive.org/details/divan-e-hafiz_20251116`
(same `DHKSMHS_01_*` filenames; Shamela-derived PDF).  Same witness, no second typing.

## 2. Internet Archive — 30 divans checked, one positive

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
| `faqiraamiralichanna_gmail_20190525_1227` | «حافظ قزوینی غنی» | 0 |
| `DivanEHafizFarsi`, `DivanEHafizBaTasheehEMuhammadQudsiFarsi`, `DivanEKuhnaEHafizFarsi`, `20260927_20260927_2353`, `20250125_20250125_1412`, `20240303_20240303_2106`, `20220422_20220422_2245`, `divan-e-hafiz_202604`, `divanehafiz`, `divanihafizshair00hafi`, `divan-hafiz-shirazi_202610`, `DivanEHafizBarAsaasENuskhahaEKhattiESadaENahumFarsi`, `DivanEHafizJildEAwwalGhazaliyat-ParvizNatelKhanlariFarsi`, `DivanEHafizMulhaqaatEGhazaliyatQasaaidMasnaviyatQataaatVaRubaiyatFarsi` | divans, Khanlari, Shamlou, 1907 print | 0 each |
| `20211104_20211104_0627`, `20260925_20260925_0208`, `hafez-odrvxoxmkt` | image-only, OCR 5–18 KB | cannot be searched; need a page-flip |

The important negative: **the Qazvini–Ghani edition itself has no فال appendix**, which
confirms the appendix in our witness is the publisher's addition.  Whatever its text is, it
came from somewhere else — that somewhere is what this survey is looking for.

## 3. Persian digital libraries — noorlib leads, all login-gated

[Noorlib](https://noorlib.ir) holds the same ۱۳۷۹ edition as a *digital text*
(`book/info/17282`, «همراه با تعبیر غزلیات»).  Its page API
(`POST /api/book/getBookPageContent`) answers without login for the current page and returns
the text, but the `html` field is obfuscated; the decoder lives in the site's JS bundle, and
one page request per call is rate-limited.  A clean second typing for the 393 entries is
therefore one decoder away, but not free.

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

## 4. Blocked to scripts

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

## 5. What only a person can do

1. **Qom, مسجد اعظم, ms 1710 (2358)** — the فالنامه with the Hafez-style incipit.  Read the
   full entry in vol. 23 of الفهرست الموحد (IA item `1_20191212_20191212_2142`,
   `23_djvu.txt` at the page of ms 1710) and, if it is the same text, request images.
2. **noorlib 163807** — free account, viewer, jump to the 48-page section after p. 480.
3. **noorlib 206358** — viewer, last ~50 pp. of the 1935 Tehran lithograph.
4. **noorlib 163417 / 164372** — same check on the 1868 and 1902 prints.
5. **HathiTrust / Gallica / LoC / QDL / Cambridge** — one manual phrase search each.
6. **Image-only IA divans** — flip to the last 30 pages of `20211104_20211104_0627`,
   `20260925_20260925_0208`, `hafez-odrvxoxmkt`.

## 6. Method notes

- IA full text: `GET https://archive.org/services/search/beta/page_production/?user_query=<phrase>&hits_per_page=100&page=1&service_backend=fts`.
  `sin=TXT` → 400.  `archive.org/search?query=…&sin=TXT` is JS-only.
- Proxy: `curl -x http://127.0.0.1:10808 …` works for Play/APKPure and Harvard; Cloudflare
  sites above refuse it too.
- Nothing here is a second *witness* of the text yet.  The ۱۳۷۹ print and its duplicate are
  one physical copy; every other candidate needs eyes.
