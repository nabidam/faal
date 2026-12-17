#!/usr/bin/env python3
"""Write a review sheet for the imported texts, with the second copy beside each one.

The modern compilation survives in two apps: Meikade 5.1.1 and Pasargad. 353 of their 493
shared records are identical letter for letter; the other 140 differ by a letter, a spacing
or a word. Those 140 are exactly the records where something is wrong in one of the copies —
so the sheet puts the differences in front of the reviewer and leaves the rest plain. That
turns "read 493 texts" into "read 493 texts, and decide 140 small questions".

Usage:
  python3 scripts/faal-review-import.py --from 1 --to 25
  python3 scripts/faal-review-import.py --only-diff --out data/review-import-diffs.md
"""

from __future__ import annotations

import argparse
import difflib
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMPORT = ROOT / "data" / "import"
FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
SECOND = "com.pasargad.falh_1"


def load(name: str) -> dict[int, str]:
    path = IMPORT / f"{name}.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text("utf-8"))
    return {int(e["order"]): e["text"] for e in data.get("entries", [])}


def kind(a: str, b: str) -> tuple[str, str]:
    """Classify every difference: a join, a hamza, or a real word. Returns (kind, detail)."""
    kinds, detail = set(), []
    aw, bw = a.split(), b.split()
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, aw, bw).get_opcodes():
        if tag == "equal":
            continue
        left, right = " ".join(aw[i1:i2]), " ".join(bw[j1:j2])
        if left.replace(" ", "") == right.replace(" ", ""):
            kinds.add("join")
        elif left.replace("ئ", "ی") == right.replace("ئ", "ی"):
            kinds.add("hamza")
        else:
            kinds.add("word")
        detail.append(f"{left or '∅'} ← {right or '∅'}")
    fa = {"word": "واژه", "join": "فاصله", "hamza": "همزه"}
    label = "+".join(fa[k] for k in sorted(kinds)) or "same"
    return label, "؛ ".join(detail)


def word_diff(a: str, b: str) -> str:
    """What changes from a to b, word by word, as one readable line."""
    aw, bw = a.split(), b.split()
    sm = difflib.SequenceMatcher(None, aw, bw)
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        left = " ".join(aw[i1:i2])
        right = " ".join(bw[j1:j2])
        if left and right:
            out.append(f"**{left}** ← **{right}**")
        elif right:
            out.append(f"**+{right}**")
        elif left:
            out.append(f"**−{left}**")
    return "؛ ".join(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--primary", default="meikade-hafez")
    ap.add_argument("--second", default=SECOND)
    ap.add_argument("--poems", default=str(ROOT / "data" / "hafez.json"))
    ap.add_argument("--from", dest="start", type=int, default=1)
    ap.add_argument("--to", dest="end", type=int, default=25)
    ap.add_argument("--orders", help="comma-separated orders instead of a range")
    ap.add_argument("--only-diff", action="store_true", help="only the records that differ")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    primary = load(args.primary)
    second = load(args.second)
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
        "# بازبینی متن‌های وارد‌شده",
        "",
        "برای هر مدخل: مطلع غزل، متن اصلی، و اگر نسخهٔ دوم (پاسارگاد) تفاوتی دارد، همان تفاوت.",
        "تفاوت‌ها به شکل **نسخهٔ اصلی** ← **نسخهٔ دوم** نوشته شده‌اند؛ نسخهٔ درست را انتخاب کنید.",
        "",
        "- اگر متن با مطلع غزل نمی‌خواند، بنویسید **جابه‌جا**.",
        "- اگر یک کلمه در هر دو نسخه غلط است، درستش را بنویسید.",
        "- اگر درست است، لازم نیست چیزی بنویسید.",
        "",
    ]

    shown = skip = 0
    for n in orders:
        text = primary.get(n)
        if not text:
            skip += 1
            continue
        twin = second.get(n, "")
        differs = bool(twin) and twin != text
        if args.only_diff and not differs:
            skip += 1
            continue
        g = poems.get(n, {})
        lines.append(f"## {n}")
        if g.get("verses"):
            lines.append("**غزل:** " + " / ".join(v["text_plain"] for v in g["verses"][:2]))
        lines.append("")
        lines.append(text)
        lines.append("")
        if differs:
            label, detail = kind(text, twin)
            lines.append(f"> **نسخهٔ دوم:** {twin}")
            if detail:
                lines.append(f"> **تفاوت ({label}):** {detail}")
            lines.append("")
        bits = [str(len(text)).translate(FA_DIGITS) + " نویسه"]
        if not twin:
            bits.append("نسخهٔ دوم ندارد")
        elif differs:
            bits.append("تفاوت: " + kind(text, twin)[0])
        else:
            bits.append("دو نسخه یکی است")
        lines.append(f"<sub>{' · '.join(bits)}</sub>")
        lines.append("")
        shown += 1

    pathlib.Path(args.out).write_text("\n".join(lines), encoding="utf-8")
    print(json.dumps({"out": args.out, "entries": shown, "skipped": skip},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
