#!/usr/bin/env python3
"""Gather every corpus into one record per ghazal.

`data/import/*.json` are per-source: one app, 495 rows. This inverts them. For each of the
495 ghazals it collects the opening couplet, the metre, and every reading any app carries for
that ghazal, then **collapses the copies**: two texts that are the same after normalisation
become one cluster with the list of apps that ship it.

That distinction is the whole point. Ghazal 1 is carried by six apps and has **two** readings
(Meikade's and Pasargad's, differing in «نگوئید»/«نگویید»). Ghazal 452 has two readings from
two unrelated lineages. Counting apps answers nothing; counting clusters tells us how many
independent witnesses a ghazal actually has.

Output (`data/import/by-ghazal.json`, gitignored like every other extract):

  { "ghazals": [ { "order": 1,
                   "opening": "الا یا ایها الساقی…",
                   "couplets": 7,
                   "metre": "…",
                   "readings": [ { "sources": ["meikade", "applover", …],
                                   "families": ["compilation"],
                                   "chars": 249,
                                   "text": "…" } ],
                   "families": { "compilation": 6, "limburg": 1 },
                   "family_count": 2 } ] }

Usage:
  python3 scripts/faal-gather.py                        # json + a summary on stdout
  python3 scripts/faal-gather.py --md 1 25              # human dossier for a range
  python3 scripts/faal-gather.py --html                 # one browsable page
"""

from __future__ import annotations

import argparse
import collections
import difflib
import html
import json
import pathlib
import statistics
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from faaltext import letters, normalise  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMPORT = ROOT / "data" / "import"
OUT = IMPORT / "by-ghazal.json"
NEAR = 0.75

# label, file stem, family, priority (lower wins when a cluster needs a representative text)
SOURCES = [
    ("meikade", "meikade-hafez", "compilation", 0),
    ("pasargad", "com.pasargad.falh_1", "compilation", 1),
    ("miroslove", "com.miroslove.falejame", "compilation", 2),
    ("applover", "com.applover.hafez", "compilation", 3),
    ("pishgo", "com.mohssenteck.pishgo", "compilation", 4),
    ("star", "com.star.falehafez", "compilation", 5),
    ("kurdsofts", "net.kurdsofts.falhafez", "compilation-expanded", 6),
    ("limburg", "com.ghazalvonlimburg.hafez", "limburg", 7),
    ("hafezfall", "com.farnood.hafezfall_47", "hafezfall", 8),
]
RECOVERED = ("recovered", "scan", 9)

FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def load_sources() -> tuple[list[tuple[str, str, int, dict[int, str]]], list[str]]:
    out, absent = [], []
    for label, stem, family, prio in SOURCES:
        path = IMPORT / f"{stem}.json"
        if not path.exists():
            absent.append(label)
            continue
        data = json.loads(path.read_text("utf-8"))
        out.append((label, family, prio,
                    {int(e["order"]): e["text"] for e in data.get("entries", []) if e.get("text")}))
    path = ROOT / "data" / "faal.json"
    if path.exists():
        rows = json.loads(path.read_text("utf-8"))
        label, family, prio = RECOVERED
        out.append((label, family, prio, {int(r["order"]): r["text"] for r in rows}))
    else:
        absent.append("recovered")
    return out, absent


def cluster(items: list[tuple[int, str, str, str]]) -> list[dict]:
    """items: (priority, label, family, text) → clusters of identical text.

    Only identical text after normalisation is collapsed. Two typings of the same reading
    stay apart on purpose: the differences between them are the review list, so merging
    them would hide the only thing we still need to decide. Near copies get a `close_to`
    pointer instead.
    """
    groups: list[dict] = []
    for prio, label, family, text in sorted(items):
        key = letters(text)
        for g in groups:
            if key == g["key"]:
                g["sources"].append(label)
                g["families"].append(family)
                break
        else:
            groups.append({"key": key, "sources": [label], "families": [family],
                           "text": normalise(text), "priority": prio})
    groups.sort(key=lambda g: (-len(set(g["families"])), -len(g["sources"]), g["priority"]))
    out = []
    for i, g in enumerate(groups):
        close = [j + 1 for j, o in enumerate(groups)
                 if j != i and difflib.SequenceMatcher(None, g["key"], o["key"]).ratio() >= NEAR]
        out.append({
            "sources": g["sources"],
            "families": sorted(set(g["families"])),
            "chars": len(g["text"]),
            "text": g["text"],
            **({"close_to": sorted(set(close))} if close else {}),
        })
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--md", nargs=2, type=int, metavar=("FROM", "TO"),
                    help="write a human dossier for that range")
    ap.add_argument("--html", action="store_true", help="write one browsable page")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    sources, absent = load_sources()
    if not sources:
        print("nothing in data/import/ — run `make fal-apks` and `make fal-import`",
              file=sys.stderr)
        return 1

    poems = json.loads((ROOT / "data" / "hafez.json").read_text("utf-8"))
    ghazals = [p for p in poems if p["collection"] == "ghazal"]

    records = []
    for p in sorted(ghazals, key=lambda g: g["number"]):
        n = p["number"]
        items = [(prio, label, family, texts[n])
                 for label, family, prio, texts in sources if n in texts]
        readings = cluster(items)
        fam = collections.Counter(f for r in readings for f in r["families"])
        records.append({
            "order": n,
            "opening": " / ".join(v["text_plain"] for v in p["verses"][:2]),
            "couplets": len(p["verses"]) // 2,
            "metre": (p.get("metre") or {}).get("name") if isinstance(p.get("metre"), dict)
            else p.get("metre"),
            "readings": readings,
            "families": dict(fam),
            "family_count": len(fam),
            "coverage": len(items),
        })

    payload = {"sources": [{"label": l, "family": f} for l, f, _, _ in sources],
               "absent": absent, "ghazals": records}
    IMPORT.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", "utf-8")

    fam_cov = collections.defaultdict(list)
    for r in records:
        for f in r["families"]:
            fam_cov[f].append(r["order"])
    per_readings = collections.Counter(len(r["readings"]) for r in records)
    per_fam = collections.Counter(r["family_count"] for r in records)
    empty = [r["order"] for r in records if not r["readings"]]
    single = [r["order"] for r in records if r["family_count"] == 1]
    multi = [r["order"] for r in records if r["family_count"] >= 3]
    chars = sum(len(x["text"]) for r in records for x in r["readings"])

    if not args.quiet:
        print(f"{'family':22s} {'ghazals':>8s} {'of 495':>7s}")
        for f in sorted(fam_cov, key=lambda k: -len(fam_cov[k])):
            print(f"{f:22s} {len(fam_cov[f]):8d} {len(fam_cov[f])/495*100:6.0f}%")
        print(f"\ndistinct readings per ghazal: "
              + ", ".join(f"{k}→{v}" for k, v in sorted(per_readings.items())))
        print(f"independent families per ghazal: "
              + ", ".join(f"{k}→{v}" for k, v in sorted(per_fam.items())))
        print(f"ghazals with no reading at all: {empty or '—'}")
        print(f"ghazals with one family only: {len(single)}  "
              f"({'…' + str(single[:12]) if single else '—'})")
        print(f"ghazals with three or more: {len(multi)}")
        print(f"total text held: {chars/1000:.0f}k chars in "
              f"{sum(len(r['readings']) for r in records)} readings")
        print(f"→ {OUT.relative_to(ROOT)}")

    if args.md:
        start, end = args.md
        lines = ["# پروندهٔ غزل‌ها", "",
                 "برای هر غزل: مطلع، بحر، و همهٔ قرائت‌های موجود از هر منبع.",
                 "قرائت‌هایی که یکسان‌اند در یک گروه جمع شده‌اند؛ تعداد گروه‌ها = تعداد "
                 "شاهد مستقل.", ""]
        for r in records:
            if not start <= r["order"] <= end:
                continue
            lines.append(f"## {r['order']}")
            lines.append(f"**مطلع:** {r['opening']}")
            meta = [f"{str(r['couplets']).translate(FA_DIGITS)} بیت"]
            if r.get("metre"):
                meta.append(str(r["metre"]))
            meta.append(f"{str(len(r['readings'])).translate(FA_DIGITS)} قرائت از "
                        f"{str(r['family_count']).translate(FA_DIGITS)} خانواده")
            lines.append(f"<sub>{' · '.join(meta)}</sub>")
            lines.append("")
            for i, x in enumerate(r["readings"], 1):
                who = "، ".join(x["sources"])
                lines.append(f"**{str(i).translate(FA_DIGITS)}.** {x['text']}")
                lines.append(f"<sub>{who} · {str(x['chars']).translate(FA_DIGITS)} نویسه</sub>")
                lines.append("")
        out = IMPORT / f"dossier-{start}-{end}.md"
        out.write_text("\n".join(lines), "utf-8")
        print(f"→ {out.relative_to(ROOT)}")

    if args.html:
        out = IMPORT / "by-ghazal.html"
        out.write_text(page(records, sources), "utf-8")
        print(f"→ {out.relative_to(ROOT)}")

    return 0


def page(records: list[dict], sources) -> str:
    e = html.escape
    rows = []
    for r in records:
        blocks = []
        for x in r["readings"]:
            blocks.append(
                f'<div class="rd"><p>{e(x["text"])}</p>'
                f'<span class="who">{e("، ".join(x["sources"]))} · {x["chars"]}</span></div>')
        rows.append(
            f'<section id="g{r["order"]}"><h2>{r["order"]} '
            f'<small>{e(r["opening"])}</small></h2>'
            f'<p class="meta">{r["couplets"]} بیت · {len(r["readings"])} قرائت · '
            f'{r["family_count"]} خانواده</p>{"".join(blocks)}</section>')
    return f"""<!doctype html><html lang="fa-IR" dir="rtl"><meta charset="utf-8">
<title>پروندهٔ غزل‌ها</title><style>
:root{{--ink:#14100c;--gold:#c9a227;--paper:#faf6ee;--soft:#6b6155}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--paper);color:var(--ink);
font:16px/1.9 "Vazirmatn",system-ui;padding:2rem}}
h1{{font-size:1.4rem}}h2{{font-size:1rem;margin:2rem 0 .2rem;border-top:1px solid #e3d9c6;
padding-top:1.2rem}}h2 small{{font-weight:400;color:var(--soft);display:block}}
.meta{{color:var(--soft);font-size:.8rem;margin:.2rem 0 1rem}}
.rd{{background:#fff;border-right:3px solid var(--gold);padding:.7rem 1rem;margin:.5rem 0;
border-radius:6px}}.rd p{{margin:0}}.who{{color:var(--soft);font-size:.75rem}}
</style><h1>پروندهٔ غزل‌ها</h1>{"".join(rows)}</html>"""


if __name__ == "__main__":
    raise SystemExit(main())
