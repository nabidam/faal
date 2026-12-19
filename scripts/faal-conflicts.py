#!/usr/bin/env python3
"""Find the words where the vision transcript and the page OCR disagree.

The 96 ppi OCR is poor — that is why the فال is read off the page image — but on the
words it did get right it is an independent witness. The review of fal 1–11 showed the
pattern: the vision pass sometimes replaced a word the OCR had read correctly
(پاکی → باکی, جستی → جنتی, برابرت → برابر). Those are single-glyph misreads, so no
language model can repair them from the text alone; a second reading has to be compared.

This is that comparison. It is deliberately dumb: fold the two transcriptions to the same
orthography, strip spaces and punctuation, diff the letters, and map every difference back
to the words it touched. A site is **not** a verdict — either side can be wrong — it is a
short list of words a human has to look at on the page.

Usage:
  python3 scripts/faal-conflicts.py                 # per-record counts, worst first
  python3 scripts/faal-conflicts.py --order 2       # every site in one record
  python3 scripts/faal-conflicts.py --json          # machine-readable, all records
"""

from __future__ import annotations

import argparse
import difflib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRAFT = ROOT / "data" / "faal-draft.json"
LAYOUT = ROOT / "data" / "import" / "scan-layout.json"

# Orthographic variants the scan and the OCR never agree on; folding them away is what
# keeps the diff from drowning in noise. Nothing here changes a word's identity.
FOLD = str.maketrans(
    {
        "ي": "ی", "ى": "ی", "ئ": "ی",
        "ك": "ک",
        "ہ": "ه", "ھ": "ه", "ۀ": "ه", "ة": "ه", "ۃ": "ه", "ە": "ه",
        "ٹ": "ت", "ڈ": "د", "ڑ": "ر", "ں": "ن",
        "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا",
        "ؤ": "و",
        "ء": "",
        "ـ": "",
        # this corpus has no numerals; a stray ۰/٠ is always a scan dot
        "۰": "", "۱": "", "۲": "", "۳": "", "۴": "",
        "۵": "", "۶": "", "۷": "", "۸": "", "۹": "",
        "٠": "", "١": "", "٢": "", "٣": "", "٤": "",
        "٥": "", "٦": "", "٧": "", "٨": "", "٩": "",
    }
)
HEADING = re.compile(r"^\s*تعبیر\s*(?:غزل)?\s*[:؛،.]?\s*")


def fold(text: str) -> tuple[str, list[int]]:
    """Letters only, plus the index of the word each letter came from."""
    letters: list[str] = []
    owner: list[int] = []
    for i, word in enumerate(text.split()):
        for ch in word.translate(FOLD):
            if ch.isalpha() or ch.isdigit():
                letters.append(ch)
                owner.append(i)
    return "".join(letters), owner


def span(owner: list[int], start: int, end: int) -> list[int]:
    """Word indices under a character range, kept inside the owner array."""
    if not owner:
        return []
    start = max(0, min(start, len(owner) - 1))
    end = max(start + 1, min(end, len(owner)))
    return sorted(set(owner[start:end]))


def word(text: str) -> str:
    """A word reduced to the letters that survive a re-reading of the page."""
    return "".join(ch for ch in text.translate(FOLD) if ch.isalpha())


TRIM = "،؛:.,!?؟»«()[]"


def trim(text: str) -> str:
    """Drop the punctuation a word carries on the page; it is not part of the reading."""
    return text.strip(TRIM).strip()


def conflicts(vision: str, ocr: str) -> list[dict]:
    """Words where the two readings differ, in vision-word order.

    Each site is `{word, vision, ocr}`; `word` is the index into `vision.split()`, so a
    renderer can mark that exact token. `ocr` may be empty when the OCR lost the word and
    `vision` may be empty when the vision pass lost it.
    """
    ocr = HEADING.sub("", ocr)
    v_words = vision.split()
    o_words = ocr.split()
    v_fold = [word(w) for w in v_words]
    o_fold = [word(w) for w in o_words]
    if not any(v_fold) or not any(o_fold):
        return []

    sites: list[dict] = []
    matcher = difflib.SequenceMatcher(None, o_fold, v_fold, autojunk=False)
    for tag, o1, o2, v1, v2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        v_text = " ".join(w for w in v_words[v1:v2] if word(w))
        o_text = " ".join(w for w in o_words[o1:o2] if word(w))
        if word(v_text) == word(o_text):
            continue  # spacing or ZWNJ only
        anchor = v1 if v1 < len(v_words) else max(0, len(v_words) - 1)
        sites.append({"word": anchor, "vision": trim(v_text), "ocr": trim(o_text)})
    return sites


def load() -> tuple[dict[int, dict], dict[int, str]]:
    drafts = {
        r["order"]: r for r in json.loads(DRAFT.read_text(encoding="utf-8"))
    }
    ocr = {
        r["page"]: r.get("fal") or ""
        for r in json.loads(LAYOUT.read_text(encoding="utf-8"))
    }
    return drafts, ocr


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--order", type=int, help="one record, every site")
    ap.add_argument("--json", action="store_true", help="all records, machine-readable")
    ap.add_argument("--limit", type=int, default=25, help="rows in the summary")
    args = ap.parse_args()

    drafts, ocr = load()
    rows = []
    for order in sorted(drafts):
        rec = drafts[order]
        page = rec.get("page")
        if not page or not ocr.get(page):
            continue
        found = conflicts(rec["text"], ocr[page])
        if found:
            rows.append({"order": order, "page": page, "sites": found})

    if args.json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
        return 0

    if args.order:
        row = next((r for r in rows if r["order"] == args.order), None)
        if not row:
            print(f"غزل {args.order}: no disagreement with the OCR")
            return 0
        print(f"غزل {row['order']} · leaf {row['page']} · {len(row['sites'])} sites")
        for s in row["sites"]:
            print(f"  vision={s['vision']!r:24} ocr={s['ocr']!r}")
        return 0

    total = sum(len(r["sites"]) for r in rows)
    clean = len(drafts) - len(rows)
    print(
        json.dumps(
            {
                "records": len(drafts),
                "with_conflict": len(rows),
                "without_conflict": clean,
                "sites": total,
                "median_sites": sorted(len(r["sites"]) for r in rows)[len(rows) // 2]
                if rows
                else 0,
            },
            ensure_ascii=False,
        )
    )
    for row in sorted(rows, key=lambda r: (-len(r["sites"]), r["order"]))[: args.limit]:
        words = "، ".join(s["vision"] or s["ocr"] or "…" for s in row["sites"][:6])
        print(f"{row['order']:>3}  ({len(row['sites'])})  {words}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
