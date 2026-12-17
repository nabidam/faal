#!/usr/bin/env python3
"""Print what the data layer actually contains, and what it still lacks.

Reads only the built files; no network, no model. `make fal-status`.

Usage:
  python3 scripts/faal-status.py
  python3 scripts/faal-status.py --json
"""

from __future__ import annotations

import argparse
import collections
import json
import pathlib
import re
import statistics
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def ranges(nums: list[int]) -> str:
    """1-3, 7, 9-11"""
    out: list[str] = []
    for n in nums:
        if out and n == prev + 1:
            if "-" in out[-1]:
                head = out[-1].split("-")[0]
                out[-1] = f"{head}-{n}"
            else:
                out[-1] = f"{out[-1]}-{n}"
        else:
            out.append(str(n))
        prev = n
    return "، ".join(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    meta = json.loads((ROOT / "data" / "meta.json").read_text("utf-8"))
    poems = json.loads((ROOT / "data" / "hafez.json").read_text("utf-8"))
    fal = json.loads((ROOT / "data" / "faal.json").read_text("utf-8"))

    ghazals = [p for p in poems if p["collection"] == "ghazal"]
    numbers = sorted(p["number"] for p in ghazals)
    covered = {e["order"] for e in fal}
    missing = [n for n in numbers if n not in covered]

    lengths = [len(e["text"]) for e in fal]
    gaps = [e["order"] for e in fal if "[نامعلوم]" in e["text"]]
    cut = [e["order"] for e in fal if not e["complete"]]
    reviewed = [e["order"] for e in fal if e["reviewed"]]

    # the imported corpus lives outside git; a fresh clone has no data/import/
    imp_dir = ROOT / "data" / "import"
    imported = {"available": False}
    base = imp_dir / "meikade-hafez.json"
    if base.exists():
        data = json.loads(base.read_text("utf-8"))
        have = {e["order"] for e in data.get("entries", [])}
        # a second typing of the same text, and the expanded edition that fills its holes
        twin_path = imp_dir / "com.pasargad.falh_1.json"
        fill_path = imp_dir / "net.kurdsofts.falhafez.json"
        words = {e["order"]: e["text"] for e in data.get("entries", [])}
        twin = {}
        if twin_path.exists():
            twin = {e["order"]: e["text"]
                    for e in json.loads(twin_path.read_text("utf-8")).get("entries", [])}
        fill = {}
        if fill_path.exists():
            fill = {e["order"]: e["text"]
                    for e in json.loads(fill_path.read_text("utf-8")).get("entries", [])}
        shared = sorted(set(words) & set(twin))
        imported = {
            "available": True,
            "source": data.get("source"),
            "entries": len(have),
            "placeholder": data.get("placeholder", []),
            "coverage": round(len(have) / len(ghazals), 3),
            "missing": [n for n in numbers if n not in have],
            "twin": twin_path.stem if twin else None,
            "twin_shared": len(shared),
            "twin_identical": sum(1 for n in shared if words[n] == twin[n]),
            "twin_differs": sum(1 for n in shared if words[n] != twin[n]),
            "filled_from": fill_path.stem if fill else None,
            "filled": [n for n in numbers if n not in have and n in fill],
            "publishable": len(have) + sum(1 for n in numbers if n not in have and n in fill),
        }

    report = {
        "poems": {
            "total": len(poems),
            "by_collection": dict(collections.Counter(p["collection"] for p in poems)),
            "hemistiches": sum(len(p["verses"]) for p in poems),
            "with_metre": sum(1 for p in poems if p.get("metre")),
            "pinned": meta["pinned_sha"][:8],
        },
        "fal": {
            "entries": len(fal),
            "coverage": round(len(fal) / len(ghazals), 3),
            "median_chars": statistics.median(lengths),
            "min_chars": min(lengths),
            "max_chars": max(lengths),
            "reviewed": len(reviewed),
            "source": dict(collections.Counter(e["source"] for e in fal)),
            "mid_text_gaps": gaps,
            "truncated_tails": cut,
        },
        "imported": imported,
        "missing": {"ghazals_without_fal": len(missing), "ranges": ranges(missing)},
    }

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return 0

    p, f = report["poems"], report["fal"]
    print(f"اشعار    {p['total']} رکورد · {p['hemistiches']} مصراع · بیت‌بندی و بحر برای "
          f"{p['with_metre']} رکورد · پین {p['pinned']}")
    print(f"          {', '.join(f'{k}: {v}' for k, v in p['by_collection'].items())}")
    print(f"فال‌ها    {f['entries']} متن ({f['coverage']*100:.0f}٪ غزل‌ها) · "
          f"میانهٔ {f['median_chars']:.0f} نویسه ({f['min_chars']}–{f['max_chars']}) · "
          f"همه {f['source'].get('recovered', 0)} بازیافته")
    print(f"بازبینی   {f['reviewed']} از {f['entries']}")
    print(f"خرابی     {len(f['mid_text_gaps'])} جای ناخوانا در میان متن: "
          f"{ranges(f['mid_text_gaps'])}")
    print(f"          {len(f['truncated_tails'])} متن نیمه‌تمام (بریدگی صفحه): "
          f"{ranges(f['truncated_tails'])}")
    print(f"کمبود     {report['missing']['ghazals_without_fal']} غزل بدون فال")
    i = report["imported"]
    if not i["available"]:
        print("وارد‌شده   ندارد (make fal-import / make fal-apks)")
    else:
        print(f"وارد‌شده  {i['entries']} متن از {i['source']} ({i['coverage']*100:.0f}٪) · "
              f"جای خالی: {ranges(i['missing']) if i['missing'] else '—'} · بازبینی 0")
        if i.get("twin"):
            print(f"          نسخهٔ دوم {i['twin']}: {i['twin_shared']} مشترک · "
                  f"{i['twin_identical']} یکی · {i['twin_differs']} تفاوت")
        if i.get("filled"):
            print(f"          جای خالی از {i['filled_from']}: {ranges(i['filled'])} "
                  f"→ قابل انتشار {i['publishable']}/495")
        print("          هنوز در data/faal.json ادغام نشده؛ تصمیم در docs/DECISION.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
