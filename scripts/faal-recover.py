#!/usr/bin/env python3
"""Recover the فال on leaves whose «تعبیر غزل» anchor the OCR destroyed.

`faal-layout.py` needs an anchor band to know where the فال begins.  On 65 leaves of the
divan the 96 ppi OCR read nothing above the middle of the page — the poem is invisible to it
and the heading with it — so the cutter had no start and skipped the leaf, even though the
page carries a complete paragraph.

For those leaves there is nothing to anchor on, so the crop is fixed: the bottom of the page,
from just under where the poem ends to the folio.  The vision model is told to transcribe the
prose paragraph only and to say so if there is none.  A leaf that answers with a sentence
about the image, or with one that starts mid-word, is dropped.

Output: `data/import/scan-recover.json` — {page, text, chars, complete, method}.  Merged into
the drafts by `scripts/faal-join.py`.

Usage:
  python3 scripts/faal-recover.py --workers 4
"""

from __future__ import annotations

import argparse
import concurrent.futures
import importlib.util
import json
import pathlib
import re
import statistics

ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("fv", ROOT / "faal-vision.py")
fv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fv)

PROMPT = (
    "این پایین یک صفحه از کتاب است. بخش نثر آن (پاراگراف «تعبیر غزل»، نه بیت‌های شعر بالای "
    "صفحه) را از آغاز تا پایان عیناً بنویس، سطر به سطر. اگر واژه‌ای ناخوانا بود [نامعلوم] "
    "بنویس. شعر را ننویس. عدد داخل پرانتز پایین صفحه را ننویس."
)
BOX = (60, 560, 557, 915)

# A transcript that talks about the image instead of reading it, or that opens on a
# conjunction, is a failed read, not a فال.
META = re.compile(r"تصویر|ارائه‌شده|استخراج|دیده نمی‌شود|وجود ندارد|پاراگراف|سطر به سطر")
OPENER = re.compile(
    r"^\s*(?:ا[یي]|بدان|بشارت|خداوند|چون|همیشه|علم|مژده|صلاح|هر|در|به|شما|تو|اگر|کاری|نیک"
    r"|«|این|ظلم|دانی|ساقی|مدتی|نصایح|حاجتی|مذتی|مدنی|تصمیم|فال)"
)
END = re.compile(r"[.۔؟!»”:]\s*$")


def read(page: int) -> dict:
    box = BOX
    fv.ident.CACHE.joinpath(f"fal_{page:04d}.png").unlink(missing_ok=True)
    try:
        text = fv.clean(fv.ident.ask(fv.crop(page, box), PROMPT))
    except Exception as exc:  # pragma: no cover - network
        return {"page": page, "status": "failed", "error": str(exc)}
    good = (
        len(text) >= 100
        and not META.search(text)
        and OPENER.match(text)
        and END.search(text)
    )
    return {
        "page": page,
        "status": "ok" if good else "rejected",
        "box": box,
        "text": text,
        "chars": len(text),
        "complete": bool(END.search(text)),
        "method": "vision-offset-crop",
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--layout", default="data/import/scan-layout.json")
    ap.add_argument("--out", default="data/import/scan-recover.json")
    ap.add_argument("--first", type=int, default=50)
    ap.add_argument("--last", type=int, default=544)
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    have = {r["page"] for r in json.loads(pathlib.Path(args.layout).read_text(encoding="utf-8"))}
    out_path = pathlib.Path(args.out)
    done: dict[int, dict] = {}
    if out_path.is_file():
        done = {r["page"]: r for r in json.loads(out_path.read_text(encoding="utf-8"))}

    todo = [p for p in range(args.first, args.last + 1) if p not in have and p not in done]
    print(f"{len(todo)} orphan leaves to read", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(read, p): p for p in todo}
        for fut in concurrent.futures.as_completed(futures):
            rec = fut.result()
            done[rec["page"]] = rec
            print(
                f"  p{rec['page']:4d} {rec['status']:9s} {rec.get('chars', 0):4d} "
                f"{(rec.get('text') or rec.get('error', ''))[:60]}",
                flush=True,
            )
            out_path.write_text(
                json.dumps([done[p] for p in sorted(done)], ensure_ascii=False, indent=1) + "\n",
                encoding="utf-8",
            )

    ok = [r for r in done.values() if r["status"] == "ok"]
    print(
        json.dumps(
            {
                "reads": len(done),
                "accepted": len(ok),
                "rejected": sum(1 for r in done.values() if r["status"] == "rejected"),
                "median_chars": statistics.median([r["chars"] for r in ok]) if ok else 0,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
