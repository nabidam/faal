#!/usr/bin/env python3
"""Compare the fal corpora we hold, and decide with numbers instead of impressions.

Every source is one JSON file in `data/import/` with the same minimal shape:

  {
    "source": "meikade-5.1.1",
    "entries": [ { "order": 1, "text": "…", … }, … ]
  }

`order` is the ghazal number in `data/hafez.json` (1–495). `data/faal.json` (the recovered
texts) is read as one more source, from its own shape.

The report answers the three questions that matter before merging anything:

  1. **coverage** — how many of the 495 ghazals does a source actually cover?
  2. **voice** — does it open with «ای صاحب فال», does it address «شما»?
  3. **kinship** — do two sources say the same thing at the same order? An exact or near
     duplicate across apps means they share an ancestor corpus, which is provenance
     information we cannot get any other way.

Usage:
  python3 scripts/faal-sources.py
  python3 scripts/faal-sources.py --json
"""

from __future__ import annotations

import argparse
import difflib
import json
import pathlib
import re
import statistics
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMPORT = ROOT / "data" / "import"
RECOVERED = ROOT / "data" / "faal.json"


def letters(text: str) -> str:
    t = text.replace("\u200c", " ").replace("\u0640", "")
    t = re.sub("[\u064B-\u0652]", "", t)
    return re.sub("[^a-z\u0600-\u06FF]", "", t.lower())


def profile(name: str, entries: dict[int, str]) -> dict:
    lengths = sorted(len(t) for t in entries.values())
    plain = " ".join(entries.values())
    return {
        "source": name,
        "entries": len(entries),
        "coverage": round(len(entries) / 495, 3),
        "min": lengths[0],
        "median": int(statistics.median(lengths)),
        "max": lengths[-1],
        "ay_saheb": sum(1 for t in entries.values() if t.lstrip().startswith("ای صاحب")),
        "shoma": len(re.findall("شما", plain)),
        "orders": sorted(entries),
    }


def kinship(a: dict[int, str], b: dict[int, str]) -> dict:
    shared = sorted(set(a) & set(b))
    if not shared:
        return {"shared_orders": 0}
    same, near = 0, []
    for n in shared:
        la, lb = letters(a[n]), letters(b[n])
        if la == lb:
            same += 1
        else:
            r = difflib.SequenceMatcher(None, la, lb).ratio()
            if r >= 0.75:
                near.append({"order": n, "ratio": round(r, 2)})
    return {
        "shared_orders": len(shared),
        "identical": same,
        "near_duplicate": len(near),
        "near_duplicate_sample": near[:5],
    }


def load() -> dict[str, dict[int, str]]:
    sources: dict[str, dict[int, str]] = {}
    if RECOVERED.exists():
        rows = json.loads(RECOVERED.read_text("utf-8"))
        sources["recovered (scan)"] = {r["order"]: r["text"] for r in rows}
    for path in sorted(IMPORT.glob("*.json")):
        data = json.loads(path.read_text("utf-8"))
        name = data.get("source") or path.stem
        entries = {
            int(e["order"]): e["text"]
            for e in data.get("entries", [])
            if e.get("text")
        }
        if entries:
            sources[f"{name}"] = entries
    return sources


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    sources = load()
    if not sources:
        print("no sources in data/import/ and no data/faal.json", file=sys.stderr)
        return 1

    names = list(sources)
    profiles = [profile(n, sources[n]) for n in names]
    pairs = []
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            pairs.append({"a": a, "b": b, **kinship(sources[a], sources[b])})

    # a merged view: which ghazals are covered by at least one source
    covered = set().union(*(set(v) for v in sources.values()))
    gaps = [n for n in range(1, 496) if n not in covered]

    report = {"profiles": profiles, "pairs": pairs,
              "covered_by_any": len(covered), "gaps": gaps}

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return 0

    print(f"{'source':28s} {'entries':>7s} {'cover':>6s} {'min':>4s} {'med':>4s} "
          f"{'max':>4s} {'ای صاحب':>8s} {'شما':>5s}")
    for p in profiles:
        print(f"{p['source']:28s} {p['entries']:7d} {p['coverage']*100:5.0f}% "
              f"{p['min']:4d} {p['median']:4d} {p['max']:4d} {p['ay_saheb']:8d} "
              f"{p['shoma']:5d}")

    if pairs:
        print("\nkinship (same ghazal number, same text?)")
        for k in pairs:
            if not k["shared_orders"]:
                continue
            print(f"  {k['a']} vs {k['b']}: {k['shared_orders']} shared, "
                  f"{k['identical']} identical, {k['near_duplicate']} near-duplicate")
            for s in k["near_duplicate_sample"]:
                print(f"      order {s['order']} ratio {s['ratio']}")

    print(f"\ncovered by at least one source: {len(covered)}/495")
    if gaps:
        print(f"no text anywhere: {gaps}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
