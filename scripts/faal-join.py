#!/usr/bin/env python3
"""Bind every فال to its ghazal and say what the print does not carry.

The edition is one ghazal per page: leaf 50 is ghazal 1 and leaf 544 is ghazal 495, so
`ghazal = leaf - 49`.  That was read off the matla of a scattered sample and held every time
(leaves 50→1, 51→2, 52→3, 56→7, 66→17, 100→51, 123→74, 150→101, 172→123, 250→201, 300→251,
544→495), and it is arithmetically forced: leaves 50–544 are exactly 495 leaves for 495
ghazals.  The printed number in the corner is *not* the corpus number — the edition counts in
its own Qazvini–Ghani order — so the binding is by position, never by that number.

What follows from it:

  * a فال cut from leaf L is the تعبیر of ghazal `L - 49`;
  * the 16 blank leaves 156–171 are ghazals 107–122, lost in the scan, not in the print;
  * this print carries a تعبیر for 414 of the 495; the rest have none printed at all, so
    they must come from another source and say so.

Text preference: the vision transcription (`faal-vision.py`) reads the page image and gives
clean prose; the OCR draft is the fallback where no transcription exists.  Both are
`recovered`; each record says which one it is (`read`) and which print it came from.

Usage:
  python3 scripts/faal-join.py                  # report
  python3 scripts/faal-join.py --write          # rewrite data/faal-draft.json
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import statistics

ROOT = pathlib.Path(__file__).resolve().parent.parent
VISION = ROOT / "data" / "import" / "scan-vision.json"
LAYOUT = ROOT / "data" / "import" / "scan-layout.json"
OCR = ROOT / "data" / "import" / "faal-draft-ocr.json"
RECOVER = ROOT / "data" / "import" / "scan-recover.json"
DRAFT = ROOT / "data" / "faal-draft.json"

# leaf 50 ↔ ghazal 1
OFFSET = 49
BLANK = tuple(range(156, 172))
GHAZALS = 495
END = re.compile(r"[.۔؟!»”:\u061f]\s*$")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vision", default=str(VISION))
    ap.add_argument("--layout", default=str(LAYOUT))
    ap.add_argument("--ocr", default=str(OCR), help="OCR drafts, used where vision has none")
    ap.add_argument(
        "--recover",
        default=str(RECOVER),
        help="فال read off leaves the cutter could not anchor (faal-recover.py)",
    )
    ap.add_argument("--out", default=str(DRAFT))
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    layout = json.loads(pathlib.Path(args.layout).read_text(encoding="utf-8"))
    vision_rows = json.loads(pathlib.Path(args.vision).read_text(encoding="utf-8"))
    vision = {
        r["page"]: r["text"]
        for r in vision_rows
        if r.get("status") == "ok" and len((r.get("text") or "").strip()) >= 80
    }
    doubt = {r["page"] for r in vision_rows if r.get("doubt")}
    ocr_path = pathlib.Path(args.ocr)
    ocr = {}
    if ocr_path.is_file():
        ocr = {r["page"]: r["text"] for r in json.loads(ocr_path.read_text(encoding="utf-8"))}

    # Leaves with no anchor: read at a fixed offset crop, so they carry no geometry.
    recovered: dict[int, str] = {}
    recover_path = pathlib.Path(args.recover)
    if recover_path.is_file():
        for r in json.loads(recover_path.read_text(encoding="utf-8")):
            if r.get("status") == "ok" and len((r.get("text") or "").strip()) >= 80:
                recovered[r["page"]] = re.sub(r"\s+", " ", r["text"]).strip()

    pages = [p["page"] for p in layout] + sorted(recovered)
    rows: dict[int, dict] = {}
    for leaf in pages:
        ghazal = leaf - OFFSET
        if not 1 <= ghazal <= GHAZALS or ghazal in rows:
            continue
        text = vision.get(leaf) or recovered.get(leaf) or ocr.get(leaf)
        if not text:
            continue
        text = re.sub(r"\s+", " ", text).strip()
        rows[ghazal] = {
            "order": ghazal,
            "page": leaf,
            "text": text,
            "chars": len(text),
            "complete": bool(END.search(text)),
            "read": (
                "vision" if leaf in vision else "vision-offset" if leaf in recovered else "ocr"
            ),
            "doubt": leaf in doubt,
            "source": "recovered",
            "print": "qazvini-ghani-1379",
        }

    out = [rows[g] for g in sorted(rows)]
    missing = [g for g in range(1, GHAZALS + 1) if g not in rows]
    blank = [leaf - OFFSET for leaf in BLANK]
    chars = [r["chars"] for r in out]
    report = {
        "ghazals": GHAZALS,
        "with_fal": len(out),
        "missing": len(missing),
        "missing_ghazals": missing,
        "lost_blank_ghazals": blank,
        "not_printed": [g for g in missing if g not in blank],
        "read_vision": sum(1 for r in out if r["read"] == "vision"),
        "read_offset": sum(1 for r in out if r["read"] == "vision-offset"),
        "finished": sum(1 for r in out if r["complete"]),
        "doubtful": [r["order"] for r in out if r["doubt"]],
        "median_chars": statistics.median(chars) if chars else 0,
    }
    print(json.dumps(report, ensure_ascii=False))

    if args.write:
        dest = pathlib.Path(args.out)
        dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {dest} ({len(out)} records)", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
