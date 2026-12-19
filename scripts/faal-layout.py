#!/usr/bin/env python3
"""Cut the scanned «تعبیر غزل» appendix by page geometry, not by text stream.

The old cutter (`faal-repair.py`) split the flat OCR text on «تعبیر غزل» headers and stopped
where the stream got noisy.  That lost 20 فال pages that carry no header and truncated 91
paragraphs where the OCR ran into the next poem.

The DjVu XML keeps every word with its box, and the page layout is fixed:

    poem couplets   two columns (one hemistich left of the mid line, one right)
    فال paragraph   full width, below the poem, one خط to the bottom margin, sometimes under
                    a «تعبیر غزل» header line or a «صاحب فال» opening

So the فال is the **bottom contiguous run of full-width lines**.  That is what this script
cuts, and it needs no per-page tuning.

Usage:
  curl -sL -o /tmp/opencode/qaz.xml https://archive.org/download/dhksmhs-01/DHKSMHS_01_djvu.xml
  python3 scripts/faal-layout.py --xml /tmp/opencode/qaz.xml --out data/import/scan-layout.json

Output: one record per leaf with a فال — {page, fal, lines, chars, y_from, y_to, noise}.
The printed page number is read from the leaf's own text (`--offset` when it is a numeral
the OCR missed), because the scan starts at the cover.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import statistics
import sys
import xml.etree.ElementTree as ET

PERSIAN = re.compile(r"[\u0600-\u06FF]")
LATIN = re.compile(r"[A-Za-z]{2,}")
# «تعبیر غزل» as the page sets it, and the loose spellings the 96 ppi OCR makes of it.
ANCHOR = re.compile(
    r"^\s*(?:تعبیر|تغییر|تعبیه|تعبر|تغبیر)(?:\s*(?:غزل|عزل|قزل|حروف))?"
    r"|صاحب\s*(?:فال|قال|حال|تال)"
)

# A line counts as full width when it reaches into both halves by at least this much.
EDGE = 12
# Words within this vertical distance belong to the same line.
LINE_TOL = 8


def noise(text: str) -> float:
    words = text.split()
    if not words:
        return 1.0
    bad = sum(1 for w in words if LATIN.search(w) or not PERSIAN.search(w) or len(w) <= 1)
    return round(bad / len(words), 3)


def page_lines(obj: ET.Element) -> list[dict]:
    """All lines of one leaf, with their boxes, in reading order."""
    lines = []
    for line in obj.iter("LINE"):
        words = []
        for w in line.iter("WORD"):
            raw = (w.text or "").strip()
            if not raw:
                continue
            try:
                x1, y1, x2, y2 = (int(v) for v in w.get("coords", "").split(","))
            except ValueError:
                continue
            words.append({"x1": x1, "y1": y1, "x2": x2, "y2": y2, "t": raw})
        if not words:
            continue
        # RTL: reading order is descending x
        words.sort(key=lambda w: -w["x1"])
        lines.append(
            {
                "x1": min(w["x1"] for w in words),
                "x2": max(w["x2"] for w in words),
                "y": statistics.median(w["y1"] for w in words),
                "y1": min(w["y1"] for w in words),
                "y2": max(w["y2"] for w in words),
                "text": " ".join(w["t"] for w in words),
                "n": len(words),
            }
        )
    lines.sort(key=lambda l: l["y"])
    return lines


def merge_bands(lines: list[dict]) -> list[dict]:
    """Group lines into horizontal bands: a couplet is two lines at the same height."""
    bands: list[list[dict]] = []
    for line in lines:
        if bands and abs(line["y"] - bands[-1][0]["y"]) <= LINE_TOL:
            bands[-1].append(line)
        else:
            bands.append([line])
    return bands


def furniture(text: str) -> bool:
    """Folio number, plate mark, stray glyph: text with no real word in it."""
    words = [w for w in re.findall(r"[\u0600-\u06FF]+", text) if len(w) >= 3]
    return not words


def glyphs(text: str) -> str:
    return re.sub(r"[^\u0600-\u06FF]+", "", text)


def trigrams(text: str) -> set[str]:
    t = glyphs(text)
    return {t[i : i + 3] for i in range(len(t) - 2)}


def hint_start(bands: list[dict], hint: str) -> int | None:
    """Which band the vision-read فال starts at, when the heading is unreadable.

    The OCR keeps the geometry but mangles the words; the vision model reads the words but
    knows nothing of the boxes.  Combine them: slide a three-band window down the page and
    keep the one whose glyph trigrams best cover the first words of the transcription.
    """
    head = glyphs(hint)[:60]
    if len(head) < 18:
        return None
    want = trigrams(head)
    best, at = 0.0, None
    for i in range(len(bands)):
        have = trigrams(" ".join(b["text"] for band in bands[i : i + 3] for b in band))
        if len(have) < 10:
            continue
        score = len(have & want) / len(want)
        if score > best:
            best, at = score, i
    return at if best >= 0.30 else None


def cut_fal(
    bands: list[dict], width: int, hint: str | None = None
) -> tuple[str, int, int, str] | None:
    """From the «تعبیر غزل» / «صاحب فال» anchor down to the foot of the page.

    The فال is always the last block of the page, so the only real question is where it
    starts and where the page furniture begins.  Anchoring on the heading is exact; the
    trailer is dropped by shape (short, narrow bands = folio number or a stray mark).
    """
    if not bands:
        return None

    start, via = None, None
    for i, band in enumerate(bands):
        if any(ANCHOR.search(b["text"]) for b in band):
            start, via = i, "heading"
            break
    if start is None and hint:
        start = hint_start(bands, hint)
        via = "vision"
    if start is None:
        return None

    end = len(bands) - 1
    while end > start and furniture(" ".join(b["text"] for b in bands[end])):
        end -= 1

    block = sorted(bands[start : end + 1], key=lambda b: b[0]["y"])
    text = " ".join(line["text"] for band in block for line in band)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 60:
        return None
    return text, start, end, via


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--xml", required=True)
    ap.add_argument("--out", default="data/import/scan-layout.json")
    ap.add_argument("--offset", type=int, default=0, help="printed page = leaf index + offset")
    ap.add_argument("--first", type=int, default=50, help="first leaf of the divan")
    ap.add_argument("--last", type=int, default=544, help="last leaf of the divan")
    ap.add_argument(
        "--vision",
        default=None,
        help="scan-vision.json; its text locates the فال start where the heading is lost",
    )
    args = ap.parse_args()

    hints: dict[int, str] = {}
    if args.vision:
        for row in json.loads(pathlib.Path(args.vision).read_text(encoding="utf-8")):
            if row.get("text") and row.get("status") == "ok":
                hints[row["page"]] = row["text"]

    out = []
    for leaf, obj in enumerate(ET.parse(args.xml).getroot().iter("OBJECT")):
        if not args.first <= leaf <= args.last:
            continue
        width = int(obj.get("width") or 0)
        lines = page_lines(obj)
        if not lines or not width:
            continue
        cut = cut_fal(merge_bands(lines), width, hints.get(leaf + args.offset))
        if not cut:
            continue
        text, start, end, via = cut
        out.append(
            {
                "leaf": leaf,
                "page": leaf + args.offset,
                "fal": text,
                "lines": end - start + 1,
                "chars": len(text),
                "noise": noise(text),
                "via": via,
            }
        )

    path = pathlib.Path(args.out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    chars = [r["chars"] for r in out]
    print(
        json.dumps(
            {
                "out": str(out),
                "pages": len(out),
                "median_chars": statistics.median(chars) if chars else 0,
                "median_noise": statistics.median(r["noise"] for r in out) if out else 0,
                "first_page": out[0]["page"] if out else None,
                "last_page": out[-1]["page"] if out else None,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
