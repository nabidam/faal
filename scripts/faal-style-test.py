#!/usr/bin/env python3
"""Can a model hold a corpus's voice? Test it on texts the model has never seen.

Three arms, same model, same ghazals:

  wit   target style + six style exemplars + the ghazal + what the other corpora say
  ctrl  target style + six style exemplars + the ghazal (no other readings)
  xfer  a scanned text, rewritten into another corpus's register (content must survive)

`wit` is the proposal being tested: fill a missing text in style X using the other witnesses.
`ctrl` isolates whether the witnesses helped or just made it generic. `xfer` tests the other
proposal — take the scanned appendix and write it in the compilation's voice.

Scoring is mechanical, not a model's opinion:

- **voice**: Burrows-style function-word profile, cosine distance to each corpus centroid.
  A limburg imitation should sit nearer the limburg centroid than any other.
- **shape**: length, sentence count, «شما» density, imperative density, against the target
  corpus's own distribution (median ± spread), not against an absolute rule.
- **content** (xfer only): character ratio to the source; a rewrite that keeps the meaning
  scores high, one that invents scores low.

The real held-out text is never in the prompt, and is printed beside the imitation for a
human verdict — the numbers only say whether it is worth a human's time.

Usage:
  FAAL_LLM_URL=http://127.0.0.1:40004/v1 FAAL_LLM_KEY=… python3 scripts/faal-style-test.py
  … --target limburg --arm wit,ctrl   --out data/import/style-test.json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import pathlib
import re
import statistics
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from faaltext import letters, normalise, plain  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMPORT = ROOT / "data" / "import"
LLM_URL = os.environ.get("FAAL_LLM_URL", "http://127.0.0.1:40004/v1").rstrip("/")
LLM_MODEL = os.environ.get("FAAL_LLM_MODEL", "deepseek-4.1-flash")
LLM_KEY = os.environ.get("FAAL_LLM_KEY", "")

# the corpora whose readings are shown to the model as "other traditions say"
WITNESS = ["meikade", "kurdsofts", "hafezfall", "recovered"]

# Persian function words: the spine of a register, and the thing a model cannot fake by
# changing the subject matter.
STOP = ["و", "که", "به", "از", "در", "را", "این", "آن", "با", "برای", "تا", "است", "هست",
        "شود", "می", "شما", "تو", "خود", "خودتان", "خودت", "اگر", "اما", "ولی", "یا",
        "هم", "بر", "نه", "چه", "چون", "پس", "هر", "یک", "دو", "کسی", "چیز", "کار", "دل"]


def call(prompt: str, system: str, max_tokens: int = 3000) -> str:
    body = {
        "model": LLM_MODEL,
        "messages": [{"role": "system", "content": system},
                     {"role": "user", "content": prompt}],
        "max_tokens": max_tokens,
        "temperature": 0.7,
        "reasoning_effort": "high",
        "chat_template_kwargs": {"thinking": True},
    }
    req = urllib.request.Request(
        f"{LLM_URL}/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json",
                 **({"Authorization": f"Bearer {LLM_KEY}"} if LLM_KEY else {})},
    )
    with urllib.request.urlopen(req, timeout=900) as r:
        data = json.load(r)
    return (data["choices"][0]["message"].get("content") or "").strip()


def profile(text: str) -> dict:
    sentences = [s for s in re.split(r"[.؛!؟\n]", text) if s.strip()]
    return {
        "chars": len(text),
        "sentences": len(sentences),
        "shoma": len(re.findall("شما|تان|شوید|کنید|دارید|هستید", text)) / max(len(sentences), 1),
        "imperative": len(re.findall(r"\b(کن|کنید|باش|باشید|بده|بگیر|بساز|بگذار|بردار)",
                                     text)) / max(len(sentences), 1),
        "religious": len(re.findall("خدا|توکل|دعا|نیت|صبر|حق|حرام|حلال|گناه|ثواب|قسمت|بخت",
                                    text)) / max(len(sentences), 1),
    }


def vector(text: str) -> dict[str, float]:
    tokens = plain(text).split()
    n = max(len(tokens), 1)
    return {w: tokens.count(w) / n for w in STOP}


def cosine(a: dict[str, float], b: dict[str, float]) -> float:
    num = sum(a.get(k, 0) * b.get(k, 0) for k in a)
    da = math.sqrt(sum(v * v for v in a.values()))
    db = math.sqrt(sum(v * v for v in b.values()))
    return num / (da * db) if da and db else 0.0


def distinctive(target: list[str], other: list[str], k: int = 40) -> set[str]:
    """Words that are frequent in one corpus and rare in the rest: its dialect, not its topic."""
    import collections
    ct = collections.Counter(w for t in target for w in plain(t).split() if len(w) > 2)
    co = collections.Counter(w for t in other for w in plain(t).split() if len(w) > 2)
    nt, no = max(sum(ct.values()), 1), max(sum(co.values()), 1)
    score = {w: (n / nt) / ((co.get(w, 0) + 1) / no) for w, n in ct.items() if n >= 5}
    return set(sorted(score, key=score.get, reverse=True)[:k])


def centroid(texts: list[str]) -> dict[str, float]:
    vecs = [vector(t) for t in texts]
    return {w: statistics.fmean(v.get(w, 0) for v in vecs) for w in STOP}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", default="limburg")
    ap.add_argument("--transfer", default="meikade", help="voice for the xfer arm")
    ap.add_argument("--arm", default="wit,ctrl,xfer")
    ap.add_argument("--cases", type=int, default=5)
    ap.add_argument("--xfer-cases", type=int, default=3)
    ap.add_argument("--out", default=str(IMPORT / "style-test.json"))
    args = ap.parse_args()
    arms = {a.strip() for a in args.arm.split(",") if a.strip()}

    data = json.loads((IMPORT / "by-ghazal.json").read_text("utf-8"))
    rows = {r["order"]: r for r in data["ghazals"]}

    def texts_of(label: str) -> dict[int, str]:
        return {o: x["text"] for o, r in rows.items() for x in r["readings"]
                if label in x["sources"]}

    target = texts_of(args.target)
    if not target:
        print(f"no {args.target} texts — run `make fal-gather` first", file=sys.stderr)
        return 1
    centroids = {name: centroid(list(texts_of(name).values()))
                 for name in {args.target, args.transfer, "hafezfall", "recovered", "limburg"}
                 if texts_of(name)}
    stats = {k: profile(t) for k, t in [(f"_{i}", s) for i, s in enumerate(target.values())]}
    med = {k: statistics.median(v[k] for v in stats.values())
           for k in ("chars", "sentences", "shoma", "imperative", "religious")}

    other_words = [w for name, tx in
                   ((n, texts_of(n)) for n in ("meikade", "kurdsofts", "hafezfall", "recovered")
                    if n != args.target) for w in tx.values()]
    dialect = distinctive(list(target.values()), other_words)
    rate = lambda t: round(100 * sum(1 for w in plain(t).split() if w in dialect)
                           / max(len(t), 1), 2)
    real_rate = statistics.median(rate(t) for t in target.values())

    def nearest(text: str) -> dict[str, float]:
        v = vector(text)
        return {name: round(cosine(v, c), 4) for name, c in centroids.items()}

    orders = sorted(target)
    picks = [orders[int(len(orders) * (i + 1) / (args.cases + 1))] for i in range(args.cases)]
    exemplars = [target[o] for o in orders[:12] if o not in picks][:6]

    system_wit = (
        "تو ویراستار یک مجموعهٔ فال حافظ هستی. فقط یک بند فارسی می‌نویسی، به همان لحن "
        "نمونه‌هایی که می‌بینی. از هیچ منبعی نقل نمی‌کنی و چیزی از خودت به عنوان «تفسیر "
        "حافظ» نمی‌سازی؛ فقط همان چیزی را که سنت‌ها می‌گویند به لحن نمونه‌ها بازمی‌گویی. "
        "بی‌هیچ مقدمه و توضیح، فقط متن فال را برگردان."
    )
    system_ctrl = system_wit
    system_xfer = (
        "تو ویراستار متنی هستی. یک متن کهن را به لحن نمونه‌های داده‌شده بازنویسی می‌کنی. "
        "معنا، تصویر و حکم متن اصلی را نگه می‌داری؛ چیزی اضافه نمی‌کنی و چیزی حذف نمی‌کنی. "
        "بی‌هیچ مقدمه، فقط بازنویسی را برگردان."
    )

    def exemplar_block(style: str) -> str:
        return "\n".join(f"- {e}" for e in exemplars) if style == args.target else "\n".join(
            f"- {t}" for t in list(texts_of(style).values())[:6])

    results = []
    for n in picks:
        r = rows[n]
        others = "\n".join(
            f"[{label}] {x['text']}" for x in r["readings"]
            for label in x["sources"] if label in WITNESS and label != args.target)
        prompt_common = (
            f"مطلع غزل: {r['opening']}\n\n"
            f"نمونه‌های لحن ({args.target}):\n{exemplar_block(args.target)}\n\n"
        )
        entry = {"arm": "wit", "order": n, "real": target[n], "family": args.target}
        if "wit" in arms:
            text = call(prompt_common + f"روایت‌های دیگر سنت‌ها از همین غزل:\n{others}\n\n"
                        f"یک فال به لحن نمونه‌ها بنویس. یک بند، میان ۱۲۰ و ۱۹۰ نویسه. "
                        f"بی‌مقدمه.", system_wit)
            entry["generated"] = normalise(text)
            results.append(entry)
        if "ctrl" in arms:
            text = call(prompt_common + "یک فال به لحن نمونه‌ها بنویس. یک بند، میان ۱۲۰ و ۱۹۰ "
                        "نویسه. بی‌مقدمه.", system_ctrl)
            results.append({"arm": "ctrl", "order": n, "real": target[n],
                            "family": args.target, "generated": normalise(text)})

    scanned = texts_of("recovered")
    xfer_orders = sorted(scanned)[:: max(len(scanned) // max(args.xfer_cases, 1), 1)]
    xfer_orders = xfer_orders[: args.xfer_cases]
    for n in xfer_orders:
        src = scanned[n]
        prompt = (f"نمونه‌های لحن مقصد:\n{exemplar_block(args.transfer)}\n\n"
                  f"متن کهن:\n{src}\n\nهمین معنا را در لحن نمونه‌ها بازنویسی کن. "
                  f"یک بند، میان ۱۵۰ و ۳۰۰ نویسه.")
        text = call(prompt, system_xfer)
        results.append({"arm": "xfer", "order": n, "real": src, "family": "recovered",
                        "target": args.transfer, "generated": normalise(text)})

    for e in results:
        e["profile"] = profile(e["generated"])
        e["nearest"] = nearest(e["generated"])
        e["real_nearest"] = nearest(e["real"])
        if e["arm"] == "xfer":
            e["content_ratio"] = round(
                __import__("difflib").SequenceMatcher(
                    None, letters(e["real"]), letters(e["generated"])).ratio(), 3)

    for e in results:
        e["dialect_rate"] = rate(e["generated"])
        e["real_dialect_rate"] = round(real_rate, 2)

    payload = {"target": args.target, "median": med, "centroids": list(centroids),
               "cases": results}
    pathlib.Path(args.out).write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n",
                                      "utf-8")
    print(json.dumps({"out": args.out, "cases": len(results)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
