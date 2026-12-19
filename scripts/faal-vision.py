#!/usr/bin/env python3
"""Read every فال straight off the page image.

The 96 ppi archive.org OCR is what `scripts/faal-layout.py` cuts and `scripts/faal-repair.py`
repairs, and it is the reason the drafts carry `[نامعلوم]` and spellings like «مشفول»: the
model can only clean what the OCR saw.  The scan itself is legible at 400%, so the same
geometric block is cropped out of the JP2 and transcribed by the vision model instead.

The block is exactly the region `cut_fal` keeps: from the «تعبیر غزل» / «صاحب فال» anchor
down past the last text line — the print's final, short line is often missing from the OCR
entirely, so the crop reaches a little below the last band to catch it.

Usage:
  python3 scripts/faal-vision.py --pages data/import/scan-layout.json \
      --out data/import/scan-vision.json --workers 3

Environment: FAAL_LLM_URL, FAAL_LLM_MODEL, FAAL_LLM_KEY (read from .env).
"""

from __future__ import annotations

import concurrent.futures
import importlib.util
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("fi", ROOT / "faal-identify.py")
ident = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ident)

spec = importlib.util.spec_from_file_location("fl", ROOT / "faal-layout.py")
layout = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layout)

PROMPT = (
    "این برش از یک صفحهٔ کتاب، یک پاراگراف فارسی است (نه شعر). "
    "آن پاراگراف را عیناً و کامل، سطر به سطر، بنویس. واژه‌ها را تغییر نده و چیزی اضافه نکن. "
    "اگر واژه‌ای ناخوانا بود همان‌جا [نامعلوم] بنویس. عدد داخل پرانتز در پایین صفحه را ننویس."
)

# The block runs to the foot of the page; the folio sits at y≈920.
FOOT = 40
FOLIO_TOP = 915

OPENER = re.compile(
    r"^\s*(?:ا[یي]|بدان|بشارت|خداوند|چون|همیشه|علم|مژده|صلاح|هر|در|به|شما|تو|اگر|کاری|نیک"
    r"|«|این|اینجا|ظلم|دانی|مژده|ساقی)"
)
END = re.compile(r"[.۔؟!»”:\u061f]\s*$")


def suspect(row: dict) -> bool:
    """A row that needs a second read: too short, cut off, or starting mid-sentence."""
    text = row.get("text") or ""
    return row.get("status") != "ok" or not END.search(text) or not OPENER.match(text)


def block_box(obj: ET.Element, width: int) -> tuple[int, int, int, int] | None:
    """Crop box for the فال block of one leaf, or None if the page has no anchor."""
    bands = layout.merge_bands(layout.page_lines(obj))
    start = None
    for i, band in enumerate(bands):
        if any(layout.ANCHOR.search(b["text"]) for b in band):
            start = i
            break
    if start is None:
        return None
    last = bands[-1]
    while layout.furniture(" ".join(b["text"] for b in last)) and len(bands) > start + 1:
        bands = bands[:-1]
        last = bands[-1]
    if len(bands) - start < 2:
        return None
    top = int(min(b["y"] for b in bands[start])) - 14
    bottom = int(max(b["y2"] for b in last)) + FOOT
    return 60, max(top, 0), width - 45, min(bottom, 950)


def crop(page: int, box: tuple[int, int, int, int]) -> pathlib.Path:
    """Cut the block out of the 4× page, with white padding so no line sits on the edge.

    Without the padding the model sometimes skipped the first line of the paragraph when it
    was clipped by the crop boundary — the text then starts mid-sentence.
    """
    from PIL import Image, ImageOps

    x1, y1, x2, y2 = box
    out = ident.CACHE / f"fal_{page:04d}.png"
    if out.is_file():
        return out
    png = ident.page_image(page)
    with Image.open(png) as im:
        cut = im.crop((x1 * 4, y1 * 4, x2 * 4, y2 * 4))
        ImageOps.expand(cut, border=(0, 48, 0, 48), fill=255).save(out)
    return out


# The heading is set in a different face and the model reads it loosely: تعبیر/تغییر/تعبیه
# on one side, غزل often as عزل.  Whatever it produced, it is page furniture.
HEADING = re.compile(r"^\s*(?:تعبی[ور]|تغییر|تعبیه|تعبیرغزل)\s*(?:غزل|عزل|قزل|هزل)?\s*[:؛،.]?\s*")
FOLIO = re.compile(r"\s*[\(«]\s*[۰-۹0-9]{1,4}\s*[\)»]\s*$")
# The formula is «ای صاحب فال» on 380 of the 414 pages; «غزل» for «فال» is the model reading
# the two words as one shape, and it appears nowhere else in the print.
MISREAD = re.compile(r"صاحب\s+غزل")


def clean(text: str) -> str:
    text = HEADING.sub("", text.strip(), count=1)
    text = MISREAD.sub("صاحب فال", text)
    text = FOLIO.sub("", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def main() -> int:
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--xml", default="/tmp/opencode/qaz.xml")
    ap.add_argument("--pages", default="data/import/scan-layout.json")
    ap.add_argument("--out", default="data/import/scan-vision.json")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument(
        "--retry",
        action="store_true",
        help="re-read only the rows that look cut off or start mid-sentence, with a taller crop",
    )
    args = ap.parse_args()

    pages = [p["page"] for p in json.loads(pathlib.Path(args.pages).read_text(encoding="utf-8"))]
    if args.limit:
        pages = pages[: args.limit]
    root = ET.parse(args.xml).getroot()
    objs = list(root.iter("OBJECT"))
    width = int(objs[0].get("width", 602))

    out_path = pathlib.Path(args.out)
    done: dict[int, dict] = {}
    if out_path.is_file():
        # re-clean on load, so a change to `clean()` applies to rows already transcribed
        for r in json.loads(out_path.read_text(encoding="utf-8")):
            if r.get("text"):
                r["text"] = clean(r["text"])
                r["chars"] = len(r["text"])
            done[r["page"]] = r
    todo = [p for p in pages if p not in done]
    if args.retry:
        todo = [p for p in pages if p in done and suspect(done[p])]
    print(f"{len(pages)} فال pages, {len(todo)} to transcribe", file=sys.stderr)

    def work(page: int) -> dict:
        box = block_box(objs[page], width)
        if box is None:
            return {"page": page, "status": "no-anchor"}
        if args.retry:
            # The block's last line is the one the OCR dropped, so it sits below the last
            # band we know about.  Re-cut to just above the folio.
            box = (box[0], box[1], box[2], FOLIO_TOP)
            crop(page, box).unlink(missing_ok=True)
        try:
            text = clean(ident.ask(crop(page, box), PROMPT))
        except Exception as exc:  # pragma: no cover
            return {"page": page, "status": "failed", "error": str(exc)}
        return {
            "page": page,
            "status": "ok" if len(text) >= 60 else "short",
            "box": box,
            "text": text,
            "chars": len(text),
        }

    # `pool.map` yields in submission order, so one stuck leaf held up every result behind
    # it.  Take them as they finish, and write after each one.
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(work, page): page for page in todo}
        for fut in concurrent.futures.as_completed(futures):
            rec = fut.result()
            done[rec["page"]] = rec
            print(
                f"  p{rec['page']:4d} {rec['status']:6s} {rec.get('chars', 0):4d} "
                f"{rec.get('text', rec.get('error', ''))[:60]}",
                file=sys.stderr,
            )
            out_path.write_text(
                json.dumps([done[p] for p in sorted(done)], ensure_ascii=False, indent=1) + "\n",
                encoding="utf-8",
            )

    rows = [done[p] for p in sorted(done)]
    lengths = sorted(r.get("chars", 0) for r in rows if r["status"] == "ok")
    print(
        json.dumps(
            {
                "out": str(out_path),
                "pages": len(rows),
                "ok": len(lengths),
                "short": sum(1 for r in rows if r["status"] == "short"),
                "median_chars": lengths[len(lengths) // 2] if lengths else 0,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
