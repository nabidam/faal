#!/usr/bin/env python3
"""Compare the fal corpora we hold, and decide with numbers instead of impressions.

Each source is one file in `data/import/`:

  { "source": "meikade-5.1.1",
    "entries": [ { "order": 1, "text": "…" }, … ] }        # attached to a ghazal
  { "source": "faal_15", "status": "unordered-pool",
    "pool": [ { "text": "…" }, … ] }                        # a bag of readings

`order` is the ghazal number in `data/hafez.json` (1–495). `data/faal.json` (the recovered
texts) is read as one more source, from its own shape. `survey.json` records the apps that
yielded nothing and why, so they still appear in the table.

The report answers four questions:

  1. **coverage** — how many of the 495 ghazals does a source actually cover?
  2. **shape** — one paragraph, or a multi-part reading? How long?
  3. **voice** — does it open with «ای صاحب فال»، does it address «شما»?
  4. **kinship** — do two sources carry the same text? Identical or near-identical text in
     two apps means they share an ancestor corpus, which is provenance information no
     licence file gives us. Unordered pools are compared by best match instead of by order.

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

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from faaltext import letters  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMPORT = ROOT / "data" / "import"
RECOVERED = ROOT / "data" / "faal.json"
NEAR = 0.75
POOL_NEAR = 0.70


def load() -> tuple[dict[str, dict[int, str]], dict[str, list[str]], list[dict]]:
    ordered: dict[str, dict[int, str]] = {}
    pools: dict[str, list[str]] = {}
    survey: list[dict] = []

    if RECOVERED.exists():
        rows = json.loads(RECOVERED.read_text("utf-8"))
        ordered["recovered (scan)"] = {r["order"]: r["text"] for r in rows}

    for path in sorted(IMPORT.glob("*.json")):
        data = json.loads(path.read_text("utf-8"))
        if path.name == "survey.json":
            survey = data.get("apps", [])
            continue
        name = data.get("source") or path.stem
        entries = {
            int(e["order"]): e["text"] for e in data.get("entries", []) if e.get("text")
        }
        if entries:
            ordered[name] = entries
        pool = [p["text"] for p in data.get("pool", []) if p.get("text")]
        if pool:
            pools[name] = pool
    return ordered, pools, survey


def profile(name: str, texts: list[str], coverage: int) -> dict:
    lengths = sorted(len(t) for t in texts)
    joined = " ".join(texts)
    paragraphs = [t.count("\n") + 1 for t in texts]
    return {
        "source": name,
        "entries": len(texts),
        "coverage": round(coverage / 495, 3),
        "min": lengths[0],
        "median": int(statistics.median(lengths)),
        "max": lengths[-1],
        "paragraphs": int(statistics.median(paragraphs)),
        "ay_saheb": sum(1 for t in texts if t.lstrip().startswith("ای صاحب")),
        "shoma": len(re.findall("شما", joined)),
    }


def kinship_ordered(a: dict[int, str], b: dict[int, str]) -> dict:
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
            if r >= NEAR:
                near.append({"order": n, "ratio": round(r, 2)})
    return {"shared_orders": len(shared), "identical": same,
            "near_duplicate": len(near), "sample": near[:4]}


def kinship_pool(pool: list[str], other: dict[int, str]) -> dict:
    """For a bag of readings: how many of them exist in an ordered corpus at any number?"""
    hay = [(n, letters(t)) for n, t in other.items()]
    hits, unwritten = 0, 0
    for text in pool:
        norm = letters(text)
        best, score = None, 0.0
        for n, t in hay:
            r = difflib.SequenceMatcher(None, norm, t).quick_ratio()
            if r > score:
                best, score = n, r
        if score > 0.6:
            score = difflib.SequenceMatcher(None, norm, dict(hay)[best]).ratio()
        if score >= POOL_NEAR:
            hits += 1
        else:
            unwritten += 1
    return {"hits": hits, "unwritten": unwritten}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    ordered, pools, survey = load()
    if not ordered and not pools:
        print("nothing in data/import/ and no data/faal.json", file=sys.stderr)
        return 1

    profiles = [profile(n, list(v.values()), len(v)) for n, v in ordered.items()]
    profiles += [profile(n, v, 0) for n, v in pools.items()]

    names = list(ordered)
    pairs = []
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            pairs.append({"a": a, "b": b, **kinship_ordered(ordered[a], ordered[b])})
    for pname, pool in pools.items():
        for oname, corpus in ordered.items():
            pairs.append({"a": pname, "b": oname, "unordered": True,
                          **kinship_pool(pool, corpus)})

    covered = set().union(*(set(v) for v in ordered.values())) if ordered else set()
    gaps = [n for n in range(1, 496) if n not in covered]
    report = {"profiles": profiles, "pairs": pairs, "survey": survey,
              "covered_by_any": len(covered), "gaps": gaps}

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return 0

    print(f"{'source':24s} {'texts':>5s} {'cover':>6s} {'min':>4s} {'med':>5s} {'max':>5s} "
          f"{'¶':>3s} {'صاحب':>5s} {'شما':>5s}")
    for p in profiles:
        print(f"{p['source']:24s} {p['entries']:5d} {p['coverage']*100:5.0f}% "
              f"{p['min']:4d} {p['median']:5d} {p['max']:5d} {p['paragraphs']:3d} "
              f"{p['ay_saheb']:5d} {p['shoma']:5d}")

    if pairs:
        print("\nkinship  (same ghazal number → same text?)")
        for k in pairs:
            if "unordered" in k:
                if k["hits"]:
                    print(f"  {k['a']} pool vs {k['b']}: {k['hits']} read as one of that "
                          f"corpus, {k['unwritten']} unlike anything in it")
                continue
            if not k["shared_orders"]:
                continue
            print(f"  {k['a']} vs {k['b']}: {k['shared_orders']} shared, "
                  f"{k['identical']} identical, {k['near_duplicate']} near")
            for s in k["sample"]:
                print(f"      order {s['order']} ratio {s['ratio']}")

    if survey:
        print("\napps that gave no corpus")
        for r in survey:
            if r["status"] in ("mapped",):
                continue
            print(f"  {r['app'][:32]:34s} {r['status']:15s} {r['note'][:88]}")

    print(f"\ncovered by at least one source: {len(covered)}/495")
    if gaps:
        print(f"no text anywhere: {gaps}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
