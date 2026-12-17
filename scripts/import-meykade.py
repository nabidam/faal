#!/usr/bin/env python3
"""Import the fal texts Meikade ships for Hafez.

Meikade (org.nilegroup.Meikade, GPLv3 code, Qt) keeps its offline library as one SQLite pack
per poet, served from an open directory. The file ends in `.gz` but is Qt's `qCompress`
container: a big-endian uint32 with the decompressed size, then a plain zlib stream. Inside,
`poem` rows carry the poem and its short reading in `phrase` — for Hafez that is one reading
per ghazal, 495 of them, in the same order as Ganjoor.

So the extraction needs no emulator, no root and no network capture:

  https://meikade.com/offlines/poet_2.sqlite.gz  ->  qUncompress  ->  sqlite  ->  records

This script only reads and normalises. It does not decide what ships; the merge into
`data/faal.json` is `scripts/faal-edit.py`'s job, and an imported text is labelled
`source: imported` there, never `recovered`.

The pack is not committed (`data/import/` is ignored); provenance records its sha256 and the
app version so the import can be re-run or dropped later.

Usage:
  python3 scripts/import-meykade.py                  # downloads, writes data/import/*.json
  python3 scripts/import-meykade.py --pack /path/poet_2.sqlite.gz
"""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import re
import sqlite3
import struct
import sys
import tempfile
import urllib.request
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
PACK_URL = "https://meikade.com/offlines/poet_2.sqlite.gz"
PACK_NAME = "poet_2.sqlite.gz"
APP = "meikade-5.1.1"
PLACEHOLDER = "هنوز تعبیری ثبت نشده"

ARABIC = str.maketrans({"ي": "ی", "ك": "ک", "ۀ": "هٔ"})
# words the app writes in the old joined form; purely orthographic
COMPOUNDS = {
    "بزودی": "به‌زودی",
    "بطور": "به‌طور",
    "بناچار": "به‌ناچار",
    "بهرحال": "به‌هرحال",
    "بهمان": "به‌همان",
    "باین": "به‌این",
    "بآن": "به‌آن",
    "مثلا": "مثلاً",
    "لذا": "لذا",
}


def quncompress(raw: bytes) -> bytes:
    """Undo Qt's qCompress: 4-byte big-endian size, then a zlib stream."""
    if raw[:1] == b"\x78":
        return zlib.decompress(raw)
    declared = struct.unpack(">I", raw[:4])[0]
    out = zlib.decompress(raw[4:])
    if len(out) != declared:
        raise SystemExit(f"qUncompress size mismatch: {len(out)} != {declared}")
    return out


def normalise(text: str) -> str:
    """Orthography only: letter forms, ZWNJ, punctuation. No rewording."""
    t = text.translate(ARABIC)
    t = t.replace("\u0640", "").replace("...", "…").replace("?", "؟")
    t = re.sub(r"\s+([،؛:.!؟])", r"\1", t)
    t = re.sub(r"([،؛:])(?=\S)", r"\1 ", t)
    t = re.sub(r"([.!؟])(?=\S)", r"\1 ", t)
    # می/نمی + verb, and the plural/comp-arative suffixes, take a ZWNJ
    t = re.sub(r"(?<![\u0600-\u06FF])(ن?می) (\S)", "\\1\u200c\\2", t)
    t = re.sub(r"(\S) (ها|های|هایی|هایم|هایت|هایش|تر|ترین)(?=[\s،؛:.!؟]|$)", "\\1\u200c\\2", t)
    # «رشته ی کار» -> «رشتهٔ کار»: a lone ی between two words is an ezafe
    t = re.sub(r"(?<=[\u0600-\u06FF]) ی (?=[\u0600-\u06FF])", "ٔ ", t)
    for old, new in COMPOUNDS.items():
        t = re.sub(rf"(?<![\u0600-\u06FF]){old}(?![\u0600-\u06FF])", new, t)
    t = re.sub(r"\s{2,}", " ", t)
    t = re.sub(r"\s+([،؛:.!؟])", r"\1", t)
    return t.strip()


def first_hemistich(db: sqlite3.Connection, poem_id: int) -> str:
    row = db.execute(
        "select text from verse where poem_id=? order by vorder limit 1", (poem_id,)
    ).fetchone()
    return row[0] if row else ""


def letters(text: str) -> str:
    """Letters only — punctuation, spacing and ZWNJ differ between the two transcriptions."""
    t = text.replace("\u200c", " ").replace("\u0640", "")
    t = re.sub("[\u064B-\u0652]", "", t)
    return re.sub("[^\u0621-\u06FF]", "", t)


def plain(text: str) -> str:
    t = text.replace("ي", "ی").replace("ك", "ک").replace("\u200c", " ")
    t = re.sub("[\u064B-\u0652\u0640]", "", t)
    t = re.sub("[^\u0600-\u06FF ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", help="local poet_2.sqlite.gz instead of downloading")
    ap.add_argument("--out", default=str(ROOT / "data" / "import" / "meikade-hafez.json"))
    ap.add_argument("--poems", default=str(ROOT / "data" / "hafez.json"))
    args = ap.parse_args()

    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    pack = pathlib.Path(args.pack) if args.pack else out.parent / PACK_NAME

    if not pack.exists():
        print(f"downloading {PACK_URL}", file=sys.stderr)
        with urllib.request.urlopen(PACK_URL, timeout=180) as r:
            pack.write_bytes(r.read())

    sha = hashlib.sha256(pack.read_bytes()).hexdigest()
    with tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False) as tmp:
        tmp.write(quncompress(pack.read_bytes()))
        db_path = pathlib.Path(tmp.name)

    db = sqlite3.connect(db_path)
    rows = list(db.execute(
        "select id, title, phrase from poem where cat_id=24 order by id"
    ))

    ghazals = {
        p["number"]: plain(p["verses"][0]["text_plain"])
        for p in json.loads(pathlib.Path(args.poems).read_text("utf-8"))
        if p["collection"] == "ghazal"
    }

    records, mismatched, empty = [], [], []
    for index, (poem_id, title, phrase) in enumerate(rows, start=1):
        # the order check: if Meikade ever re-orders a ghazal, we must not silently shift
        head = letters(first_hemistich(db, poem_id))
        expected = letters(ghazals.get(index, ""))
        if expected and head and head[:20] != expected[:20]:
            mismatched.append({"order": index, "poem_id": poem_id,
                               "meikade": head[:40], "ganjoor": expected[:40]})
        text = (phrase or "").strip()
        if not text or PLACEHOLDER in text:
            empty.append(index)
            continue
        records.append({
            "order": index,
            "poem_id": poem_id,
            "title": title,
            "text": normalise(text),
            "source": "imported",
            "provenance": APP,
        })

    db.close()
    db_path.unlink(missing_ok=True)

    payload = {
        "source": APP,
        "pack_url": PACK_URL,
        "pack_sha256": sha,
        "ghazals": len(rows),
        "with_text": len(records),
        "placeholder": empty,
        "order_mismatch": mismatched,
        "entries": records,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", "utf-8")

    lengths = sorted(len(r["text"]) for r in records)
    print(json.dumps({
        "out": str(out),
        "ghazals": len(rows),
        "imported": len(records),
        "placeholder": empty,
        "order_mismatch": len(mismatched),
        "median_chars": lengths[len(lengths) // 2],
        "min_chars": lengths[0],
        "max_chars": lengths[-1],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
