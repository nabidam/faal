#!/usr/bin/env python3
"""Write a review sheet: one section per fal, with the ghazal's opening couplet above it.

The sheet is the only thing a human reads; it shows where the fal sits in the order, what
the ghazal next to it opens with, and what a reviewer should look for — whether the text
belongs to that ghazal at all (`جابه‌جا`), and whether any clause is still broken.

Usage:
  python3 scripts/faal-review.py --from 1 --to 30 --out data/review-1-30.md
  python3 scripts/faal-review.py --orders 6,13,14 --out data/review-1-30b.md
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--faal", default=str(ROOT / "data" / "faal.json"))
    ap.add_argument("--poems", default=str(ROOT / "data" / "hafez.json"))
    ap.add_argument("--from", dest="start", type=int, default=1)
    ap.add_argument("--to", dest="end", type=int, default=30)
    ap.add_argument("--orders", help="comma-separated orders instead of a range")
    ap.add_argument("--out", required=True)
    ap.add_argument("--title", default="")
    args = ap.parse_args()

    faal = {e["order"]: e for e in json.loads(pathlib.Path(args.faal).read_text("utf-8"))}
    poems = {
        p["number"]: p
        for p in json.loads(pathlib.Path(args.poems).read_text("utf-8"))
        if p["collection"] == "ghazal"
    }

    orders = (
        [int(x) for x in args.orders.split(",") if x.strip()]
        if args.orders
        else list(range(args.start, args.end + 1))
    )

    lines = [
        f"# {args.title or 'بازبینی فال‌ها'}",
        "",
        "برای هر مدخل: مطلع غزل (برای تطبیق)، سپس متن فال.",
        "",
        "- اگر فال با مطلع غزل نمی‌خواند و به غزل دیگری تعلق دارد، بنویسید **جابه‌جا**.",
        "- اگر کلمه یا جمله‌ای هنوز خراب است، همان را با «» علامت بزنید.",
        "- اگر درست است، لازم نیست چیزی بنویسید.",
        "",
    ]

    missing = 0
    for n in orders:
        e = faal.get(n)
        g = poems.get(n)
        if not e or not g:
            missing += 1
            continue
        lines.append(f"## {n}")
        if g["verses"]:
            first = " / ".join(v["text_plain"] for v in g["verses"][:2])
            lines.append(f"**غزل:** {first}")
        lines.append("")
        lines.append(e["text"])
        lines.append("")
        if e.get("note"):
            lines.append(f"> ویرایش: {e['note']}")
            lines.append("")
        bits = [str(len(e["text"])).translate(FA_DIGITS) + " نویسه"]
        if e.get("page"):
            bits.append("صفحهٔ چاپی " + str(e["page"] + 1).translate(FA_DIGITS))
        if e["reviewed"]:
            bits.append(f"بازبینی‌شده {e['reviewed'].translate(FA_DIGITS)}")
        if "[نامعلوم]" in e["text"]:
            bits.append("جای ناخوانا دارد — به تصویر صفحه نگاه کنید")
        if e.get("doubt"):
            bits.append("خواندن نخستین واژه‌ها مردد است")
        if not e.get("complete"):
            bits.append("بی‌نقطه پایان")
        lines.append(f"<sub>{' · '.join(bits)}</sub>")
        lines.append("")

    pathlib.Path(args.out).write_text("\n".join(lines), encoding="utf-8")
    print(
        json.dumps(
            {"out": args.out, "entries": len(orders) - missing, "skipped": missing},
            ensure_ascii=False,
        ),
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
