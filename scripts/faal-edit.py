#!/usr/bin/env python3
"""Apply the human review to the machine drafts and publishable text.

`data/faal-draft.json` is regenerable from the scan: it always contains the LLM's repair of
the OCR, `[نامعلوم]` included. This script is the editorial layer on top of it and is the
only place hand edits live.

Two things happen here:

  1. a mechanical cleanup that is safe for every entry — the `[نامعلوم]` that closes a block
     is almost never a gap in the text, it is the page turning into the next poem (the OCR
     ran on past the فال and dissolved into the following couplets), so it is dropped
     together with the punctuation it hangs on;
  2. explicit rewrites for the entries a human has read and marked broken (`EDITS`). A
     rewrite may repair grammar and drop a clause the scan destroyed; it may not add
     imagery, interpretation or advice that the source does not have. Whatever was cut is
     recorded in `note`, so a better scan can put it back.

The result is `data/faal.json` — the set the app publishes, with `reviewed` dates.

Usage:
  python3 scripts/faal-edit.py            # draft -> faal.json
  python3 scripts/faal-edit.py --check    # report only, write nothing
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRAFT = ROOT / "data" / "faal-draft.json"
OUT = ROOT / "data" / "faal.json"

MARK = "[نامعلوم]"
REVIEWED = "2026-12-17"

# Entries read and corrected by the owner. `note` says what the scan lost.
EDITS: dict[int, dict[str, str]] = {
    6: {
        "text": (
            "ای صاحب فال، آدم خوش‌قلبی هستی؛ اما کمی بندپروازی می‌کنی و پا را از گلیم خود "
            "فراتر می‌گذاری؛ غالباً کارهایت با خطر و ریسک توأم است؛ تا حالا زیاد هم بد "
            "نیاوردی؛ اما بدان که (یک بار جستی ملخک، دوبار…)؛ لذا اگر می‌خواهی طعم شکست را "
            "نچشی، احتیاط کن. توکل بر خدا را فراموش نکن."
        ),
        "note": (
            "ادامهٔ ضرب‌المثل «یک بار جستی ملخک، دوبار…» و دنبالهٔ صفحه ناخوانا بود. "
            "«بندپروازی» را بازبین مشکوک علامت زده؛ اصل واژه در اسکن خوانا نیست."
        ),
    },
    13: {
        "text": (
            "ای صاحب فال، آنچه مورد محبت و علاقهٔ تو است در دست دیگری قرار دارد؛ تصور مکن "
            "ناخودآگاه که نیک‌آگاه هم می‌باشد. بسیاری از آدم‌ها مدت‌ها بسیار از عمر خود را در "
            "این حالت تلف کردند؛ لکن تو هشیار باش و با چشم بصیرت به اوضاع حاکم توجه کن و "
            "عاقلانه تصمیم بگیر؛ به هر جهت بهتر است که فکرش را از سر بدر کنی."
        ),
        "note": "«بد رکنی» در OCR؛ «از سر بدر کردن» خوانده شد. دنبالهٔ صفحه حذف شد.",
    },
    14: {
        "text": (
            "ای صاحب فال، بازیچهٔ نگاه‌ها شده‌ای و خواستار کسی هستی؛ در راه وصال او حاضری "
            "به هر سختی تن دهی. اما بدان که از او جز حسرت و آه چیزی نصیب نداری؛ تا دیر "
            "نشده است تکلیف خود را معین کن."
        ),
        "note": (
            "عبارت «و چرب‌دل بلکه صددل انبوهی» در OCR آشفته بود و حذف شد. بازبین «نه یک» را "
            "برداشت؛ فال او را خواستار یک کس می‌داند."
        ),
    },
    21: {
        "text": (
            "ای صاحب فال، به کاری دلبسته‌ای و شخصی را می‌خواهی و به مسائل حاشیهٔ این "
            "خواسته‌هایت توجه نداری. اگر خوب فکر کنی متوجه می‌شوی که خواسته‌هایت عقلانی "
            "نیست. بدان که هر کس طالب چیزی است؛ تو هم سعی و تلاش صادقانه داشته باش، "
            "انشاءالله موفق می‌شوی. آسایش و رفاه را هم باید با تلاش به دست آورد."
        ),
        "note": "دو جای متن در OCR ناخوانا بود («طالب …»، «و … صادقانه»)؛ جمله با همان معنا بازسازی شد.",
    },
    24: {
        "text": (
            "ای صاحب طالع، سخت شیفتهٔ دنیا و زرق و برق‌های آن هستی. البته مشابه تو بسیار "
            "است. اما شیفتگی تو شبیه گول خوردن است و می‌توان گفت مظاهر دنیا تو را فریب داده "
            "است؛ پس نصیحتی به تو دارم و آن اینکه دنیا و متعلقات آن اصلاً ارزش آن را ندارد "
            "که به کسی، ولو دشمن خودت، بدی کنی. خدا را فراموش مکن."
        ),
        "note": "«تا فریب داده‌ه» در OCR ناخوانا؛ «تو را فریب داده است» خوانده شد.",
    },
    25: {
        "text": (
            "ای صاحب فال، چیزی را از دست داده‌ای یا شخص باارزشی را از خود روگردان نموده‌ای؛ "
            "بدان که رفتارت اشتباه بوده و باید درصدد تلافی برآیی. آنچه در سرنوشت تو پیدا "
            "است، خطای خود جبران‌پذیر است؛ لذا در رفع اشتباه خود تأمل روا مدار. موفق باشی."
        ),
        "note": "«دعای …» در پایان ناخوانا بود و حذف شد.",
    },
    26: {
        "text": (
            "ای صاحب فال، غمی سنگین در دل و دلی شکسته در سینه داری؛ اما خوب جایی پناه بردی و "
            "با خوب کسی راز و نیاز می‌کنی و از خوب کسی طلب یاری داری. آفرین بر تو که گناه "
            "اطرافیان را بخشیدی و از خدا چاره‌جویی می‌کنی. همان‌طوری که در شاهد، تو را خدا "
            "می‌دانی، حتماً موفق می‌شوی انشاءالله."
        ),
        "note": "جملهٔ پایانی «آمده است تو همه چیز …» ناخوانا بود و حذف شد.",
    },
    29: {
        "text": (
            "ای پویندهٔ طالع و ای صاحب فال، آشنایی داری که با هم خیلی نزدیک هستید و منافع شما "
            "به یکدیگر مربوط است؛ تو به هرچه پیش آید راضی هستی اما آن دیگری به بیش از حق "
            "خود طمع دارد، البته به تو نیز علاقه‌مند است. از راه رفاقت و با محبت مشکل "
            "فیمابین را حل کنید؛ کارتان به سرانجام می‌رسد."
        ),
        "note": "دنبالهٔ صفحه («رھت ت۶ …») ناخوانا بود و حذف شد.",
    },
}

# Entries the owner read and left as they were.
APPROVED = list(range(1, 31))


def tidy(text: str) -> str:
    text = re.sub(r"\s+", " ", text)
    text = text.replace("‹", "«").replace("›", "»")
    # the OCR prints » wherever the page has a comma; a real closing quote stays one
    out: list[str] = []
    depth = 0
    for ch in text:
        if ch == "«":
            depth += 1
            out.append(ch)
        elif ch == "»":
            if depth:
                depth -= 1
                out.append(ch)
            else:
                out.append("،")
        else:
            out.append(ch)
    text = "".join(out)
    # the block ends where the page ended; what the OCR appended is the next poem
    text = re.sub(rf"[\s،؛»]*{re.escape(MARK)}[\s،؛»]*$", "", text)
    text = re.sub(r"\s+([،؛.:])", r"\1", text)
    text = re.sub(r"([،؛])\1+", r"\1", text)
    return text.strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="report only")
    args = ap.parse_args()

    drafts = json.loads(DRAFT.read_text(encoding="utf-8"))
    out = []
    stripped = 0
    for e in drafts:
        n = e["order"]
        text = tidy(e["text"])
        if MARK in e["text"] and MARK not in text:
            stripped += 1
        rec = {
            "order": n,
            "text": text,
            "source": "recovered",
            "reviewed": REVIEWED if n in APPROVED else None,
            "ocr": e["ocr"],
            "noise": e["noise"],
        }
        if n in EDITS:
            rec["text"] = EDITS[n]["text"]
            rec["note"] = EDITS[n]["note"]
            rec["reviewed"] = REVIEWED
            rec["edited"] = REVIEWED
        # an entry that stops mid-sentence lost its tail to the page break, not to us
        rec["complete"] = bool(re.search(r"[.؟!»]$", rec["text"])) and len(rec["text"]) >= 120
        out.append(rec)

    left = [r["order"] for r in out if MARK in r["text"]]
    cut = [r["order"] for r in out if not r["complete"]]
    report = {
        "entries": len(out),
        "trailing_marker_removed": stripped,
        "edited": sorted(EDITS),
        "reviewed": sum(1 for r in out if r["reviewed"]),
        "unfinished": len(cut),
        "unfinished_orders": cut,
        "still_has_gap": len(left),
        "still_has_gap_orders": left,
        "median_chars": sorted(len(r["text"]) for r in out)[len(out) // 2],
    }
    print(json.dumps(report, ensure_ascii=False))

    if not args.check:
        OUT.write_text(
            json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
        )
        print(f"wrote {OUT.relative_to(ROOT)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
