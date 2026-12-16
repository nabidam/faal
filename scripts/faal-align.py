#!/usr/bin/env python3
"""Check which ghazal each drafted فال belongs to.

The appendix prints a poem, then its «تعبیر غزل», so the draft order should equal the
ghazal order — but one lost header shifts everything after it. This script asks a model,
for every entry, which of five neighbouring ghazals the text actually fits, and reports
the chosen offset. A healthy run is a diagonal: order n ↔ ghazal n.

Usage:
  python3 scripts/faal-align.py --draft data/faal-draft.json --poems data/hafez.json \
      --out data/faal-align.json

Environment: FAAL_LLM_URL, FAAL_LLM_MODEL (see scripts/faal-repair.py).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

LLM_URL = os.environ.get("FAAL_LLM_URL", "http://127.0.0.1:30000/v1").rstrip("/")
LLM_MODEL = os.environ.get("FAAL_LLM_MODEL", "/models/deep")

SYSTEM = (
    "تو داوری. یک متن «فال» و چند غزل حافظ به تو داده می‌شود. فقط بگو این فال به کدام غزل "
    "تعلق دارد، بر اساس هم‌خوانی مضمون و واژه‌ها (نه شماره). پاسخ را تنها به این شکل بده: "
    "«شماره: N | اطمینان: ۰٫۸» و اگر هیچ‌کدام نمی‌خواند: «شماره: هیچ | اطمینان: ۰٫۰». "
    "هیچ توضیح دیگری ننویس."
)


def chat(prompt: str, tries: int = 3) -> str:
    body = {
        "model": LLM_MODEL,
        "temperature": 0,
        "max_tokens": 200,
        "chat_template_kwargs": {"thinking": False},
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": prompt},
        ],
    }
    data = json.dumps(body).encode()
    last: Exception | None = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(
                f"{LLM_URL}/chat/completions",
                data=data,
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=120) as r:
                payload = json.load(r)
            out = (payload["choices"][0]["message"].get("content") or "").strip()
            if out:
                return out
        except (urllib.error.URLError, TimeoutError, OSError, KeyError) as exc:
            last = exc
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"llm failed: {last}")


def brief(p: dict) -> str:
    first = p["verses"][0]["text_plain"] if p["verses"] else ""
    summary = (p.get("summary") or "")[:180]
    return f"{p['number']}. {first}\n   {summary}"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--draft", default="data/faal-draft.json")
    ap.add_argument("--poems", default="data/hafez.json")
    ap.add_argument("--out", default="data/faal-align.json")
    ap.add_argument("--window", type=int, default=2)
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    drafts = json.loads(pathlib.Path(args.draft).read_text(encoding="utf-8"))
    poems = [p for p in json.loads(pathlib.Path(args.poems).read_text(encoding="utf-8"))
             if p["collection"] == "ghazal"]
    by_num = {p["number"]: p for p in poems}
    top = max(by_num)

    def work(entry: dict):
        n = entry["order"]
        cands = [by_num[k] for k in range(max(1, n - args.window), min(top, n + args.window) + 1)]
        listing = "\n".join(brief(p) for p in cands)
        prompt = f"فال:\n{entry['text']}\n\nغزل‌ها:\n{listing}"
        try:
            raw = chat(prompt)
        except Exception as exc:  # pragma: no cover
            return {"order": n, "status": "failed", "error": str(exc)}
        digits = "".join(ch for ch in raw.split("|")[0] if ch.isdigit() or ch in "۰۱۲۳۴۵۶۷۸۹")
        digits = digits.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
        conf = ""
        if "اطمینان" in raw:
            conf = raw.split("اطمینان", 1)[1]
        conf_digits = "".join(ch for ch in conf if ch.isdigit() or ch in "۰۱۲۳۴۵۶۷۸۹")
        conf_digits = conf_digits.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
        chosen = int(digits) if digits and digits.isdigit() else None
        confidence = None
        if conf_digits:
            if "." in conf or "٫" in conf:
                confidence = float(conf_digits[0] + "." + conf_digits[1:])
            else:
                confidence = min(1.0, float(conf_digits) / 10)
        return {
            "order": n,
            "status": "ok",
            "ghazal": chosen,
            "offset": (chosen - n) if chosen else None,
            "confidence": confidence,
            "raw": raw[:80],
        }

    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for rec in pool.map(work, drafts):
            results.append(rec)

    results.sort(key=lambda r: r["order"])
    pathlib.Path(args.out).write_text(
        json.dumps(results, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )

    ok = [r for r in results if r["status"] == "ok"]
    offsets: dict[int, int] = {}
    for r in ok:
        offsets[r["offset"]] = offsets.get(r["offset"], 0) + 1
    print(json.dumps({
        "entries": len(results),
        "judged": len(ok),
        "offset_histogram": dict(sorted(offsets.items(), key=lambda kv: -kv[1])),
        "off_diagonal": [r["order"] for r in ok if r["offset"] != 0],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
