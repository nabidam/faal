#!/usr/bin/env python3
"""Split the scanned divan page by page and pull each page's «تعبیر غزل» paragraph.

Why page-level: the printed book prints one ghazal per page and its فال at the foot of
that same page. The text dump (`_djvu.txt`) loses that boundary, which is how we ended up
believing the appendix stopped at 241 entries. The page objects in `_djvu.xml` keep the
order and the printed page number, so the فال can be tied to a ghazal position again.

Input: the item's `_djvu.xml` (default: fetched from archive.org), or a local copy.
Output: `data/import/scan-pages.json`, one record per leaf.

Usage:
  python3 scripts/faal-pages.py --xml /tmp/opencode/qaz.xml
  make fal-pages
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys
import urllib.request

ITEM = "https://archive.org/download/dhksmhs-01/DHKSMHS_01_djvu.xml"
OUT = pathlib.Path("data/import/scan-pages.json")

PAGE = re.compile(r'PAGE" value="[^"]*?(\d{4})\.djvu')
WORD = re.compile(r"<WORD[^>]*>(.*?)</WORD>", re.S)
PERSIAN = re.compile(r"[\u0600-\u06FF]")
LATIN = re.compile(r"[A-Za-z]")
# a printed page number: bare digits, or wrapped in brackets, Persian or Latin
PAGENO = re.compile(r"^[\(\)\[\]«».\s]*[0-9۰-۹]{1,3}[\(\)\[\]«».\s]*$")


def fetch(url: str) -> str:
    with urllib.request.urlopen(url, timeout=600) as r:
        return r.read().decode("utf-8", "replace")


def leaves(xml: str) -> list[dict]:
    out = []
    for obj in re.findall(r"<OBJECT .*?</OBJECT>", xml, re.S):
        m = PAGE.search(obj)
        if not m:
            continue
        words = [w.strip() for w in WORD.findall(obj)]
        out.append({"leaf": int(m.group(1)), "words": words})
    out.sort(key=lambda r: r["leaf"])
    return out


def paragraph(words: list[str]) -> str | None:
    """The page's فال: the prose block that ends the page.

    Most pages print «تعبیر غزل» then the paragraph, but the OCR drops that heading on
    roughly a fifth of them, so the heading is only a hint. What always holds is the shape:
    the page ends with clean Persian prose right after the garbled couplets, so walk back
    from the last word while it still looks like prose.
    """
    # 1. prefer the printed heading when the OCR saw it
    for i, w in enumerate(words):
        if w.startswith("تعبیر") and i + 1 < len(words) and words[i + 1].startswith("غزل"):
            body = []
            for x in words[i + 2 :]:
                if PAGENO.match(x):
                    break
                body.append(x)
            if len(" ".join(body)) > 60:
                return clean(body)

    # 2. no heading: anchor on «صاحب» / «صاحب فال», which the OCR reads reliably even
    #    when it loses the two-word heading
    for i in range(len(words) - 1, -1, -1):
        w = words[i]
        if w.startswith("صاحب") or w.startswith("صاحو") or w.startswith("عاحب"):
            body = []
            for x in words[i - 1 :] if i else words:
                if PAGENO.match(x):
                    break
                body.append(x)
            text = clean(body)
            if len(text) > 80:
                return text
            break
    return None


def clean(tokens: list[str]) -> str:
    text = " ".join(tokens).strip()
    text = re.sub(r"\s+([،؛.:»])", r"\1", text)
    return text


def quality(text: str) -> float:
    words = text.split()
    if not words:
        return 1.0
    bad = sum(1 for w in words if LATIN.search(w) or not PERSIAN.search(w) or len(w) <= 1)
    return round(bad / len(words), 3)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--xml", help="local DHKSMHS_01_djvu.xml; omitted = download")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()

    xml = pathlib.Path(args.xml).read_text(encoding="utf-8", errors="replace") if args.xml else fetch(ITEM)
    pages = leaves(xml)
    recs = []
    for p in pages:
        text = paragraph(p["words"])
        recs.append(
            {
                "leaf": p["leaf"],
                "page": p["leaf"] + 1,  # printed p.51 = leaf 50
                "fal": text,
                "chars": len(text or ""),
                "noise": quality(text) if text else None,
            }
        )

    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(recs, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    got = [r for r in recs if r["fal"] and r["chars"] > 40]
    blank = [r for r in recs if not r["fal"]]
    print(
        json.dumps(
            {
                "out": str(out),
                "leaves": len(recs),
                "with_fal": len(got),
                "without_fal": len(blank),
                "median_chars": sorted(r["chars"] for r in got)[len(got) // 2] if got else 0,
                "median_noise": sorted(r["noise"] for r in got)[len(got) // 2] if got else 0,
            },
            ensure_ascii=False,
        ),
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
