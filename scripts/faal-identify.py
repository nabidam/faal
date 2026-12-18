#!/usr/bin/env python3
"""Identify, for every فال page, which ghazal it belongs to.

The scan prints each ghazal's poem above its «تعبیر غزل», and page 545 of the print carries
the ghazal number in its top corner — but the 96 ppi OCR cannot read either the digits or the
nastaliq.  The sequence is *not* the ghazal number: the print skips the فال on ~83 pages.

So: the poem is transcribed from the page image by a vision model (5× upscale is enough), then
fuzzy-matched against every couplet of every ghazal in the pinned corpus.  The page's ghazal is
the best match; the run is validated by requiring the mapping to be strictly increasing.

Usage:
  python3 scripts/faal-identify.py --pages data/import/scan-layout.json \
      --out data/import/scan-ghazal.json --workers 3

Environment: FAAL_LLM_URL, FAAL_LLM_MODEL, FAAL_LLM_KEY (read from .env, see faal-repair.py).
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.request


def load_env(path: pathlib.Path) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


load_env(pathlib.Path(__file__).resolve().parent.parent / ".env")
LLM_URL = os.environ.get("FAAL_LLM_URL", "http://127.0.0.1:30000/v1").rstrip("/")
LLM_MODEL = os.environ.get("FAAL_LLM_MODEL", "/models/deep")
LLM_KEY = os.environ.get("FAAL_LLM_KEY", "")

JP2 = "https://archive.org/download/dhksmhs-01/DHKSMHS_01_jp2.zip/DHKSMHS_01_jp2%2F"
CACHE = pathlib.Path("/tmp/opencode/jp2")

PROMPT = (
    "این صفحه از دیوان حافظ است. بیتی که با حروف درشت نستعلیق در بالای صفحه چاپ شده را "
    "عیناً و کامل بنویس (هر دو مصراع). فقط همان بیت را بنویس، بدون توضیح."
)

ARABIC = str.maketrans({"ي": "ی", "ك": "ک", "ۀ": "ه", "أ": "ا", "إ": "ا", "آ": "ا"})


def norm(text: str) -> str:
    text = text.translate(ARABIC)
    text = re.sub(r"[\u064B-\u0652\u200c\u200f\u200e]", "", text)
    text = re.sub(r"[^\u0600-\u06FF ]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def grams(text: str, n: int = 3) -> set[str]:
    t = norm(text).replace(" ", "")
    return {t[i : i + n] for i in range(len(t) - n + 1)}


def page_image(page: int) -> pathlib.Path:
    """Fetch the leaf from the JP2 zip and upscale it enough for the model to read."""
    CACHE.mkdir(parents=True, exist_ok=True)
    png = CACHE / f"{page:04d}.png"
    if png.is_file():
        return png
    jp2 = CACHE / f"{page:04d}.jp2"
    if not jp2.is_file():
        urllib.request.urlretrieve(f"{JP2}DHKSMHS_01_{page:04d}.jp2", jp2)
    subprocess.run(
        ["magick", str(jp2), "-resize", "400%", "-colorspace", "Gray", "-sharpen", "0x1", str(png)],
        check=True,
        capture_output=True,
    )
    return png


def transcribe(page: int) -> str:
    png = page_image(page)
    b64 = base64.b64encode(png.read_bytes()).decode()
    body = {
        "model": LLM_MODEL,
        "temperature": 0,
        "max_tokens": 200,
        "chat_template_kwargs": {"thinking": False},
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": "data:image/png;base64," + b64}},
                ],
            }
        ],
    }
    req = urllib.request.Request(
        f"{LLM_URL}/chat/completions",
        data=json.dumps(body).encode(),
        headers={
            "Content-Type": "application/json",
            **({"Authorization": f"Bearer {LLM_KEY}"} if LLM_KEY else {}),
        },
    )
    with urllib.request.urlopen(req, timeout=300) as r:
        payload = json.load(r)
    return (payload["choices"][0]["message"].get("content") or "").strip()


def load_ghazals(path: str) -> list[dict]:
    poems = [p for p in json.load(open(path)) if p["collection"] == "ghazal"]
    for p in poems:
        lines = [v["text_plain"] for v in p["verses"]]
        p["_couplets"] = [" ".join(lines[i : i + 2]) for i in range(0, len(lines), 2)]
        p["_grams"] = [grams(c) for c in p["_couplets"][:6]]
    return poems


def best_match(text: str, poems: list[dict]) -> tuple[int, float, int]:
    """Highest trigram overlap over each ghazal's first couplets."""
    g = grams(text)
    if not g:
        return 0, 0.0, -1
    best = (0, 0.0, -1)
    for p in poems:
        for idx, cg in enumerate(p["_grams"]):
            if not cg:
                continue
            score = len(g & cg) / len(g | cg)
            if score > best[1]:
                best = (p["number"], score, idx)
    return best


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", default="data/import/scan-layout.json")
    ap.add_argument("--hafez", default="data/hafez.json")
    ap.add_argument("--out", default="data/import/scan-ghazal.json")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    pages = [p["page"] for p in json.loads(pathlib.Path(args.pages).read_text(encoding="utf-8"))]
    if args.limit:
        pages = pages[: args.limit]
    poems = load_ghazals(args.hafez)

    out_path = pathlib.Path(args.out)
    done: dict[int, dict] = {}
    if out_path.is_file():
        done = {r["page"]: r for r in json.loads(out_path.read_text(encoding="utf-8"))}
    todo = [p for p in pages if p not in done]
    print(f"{len(pages)} فال pages, {len(todo)} to identify", file=sys.stderr)

    def work(page: int) -> dict:
        try:
            text = transcribe(page)
        except Exception as exc:  # pragma: no cover
            return {"page": page, "status": "failed", "error": str(exc)}
        number, score, idx = best_match(text, poems)
        return {
            "page": page,
            "status": "ok" if score >= 0.25 else "weak",
            "ghazal": number,
            "score": round(score, 3),
            "couplet": idx,
            "matla": text,
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for rec in pool.map(work, todo):
            done[rec["page"]] = rec
            print(
                f"  p{rec['page']:4d} {rec['status']:6s} ghazal={rec.get('ghazal', 0):3d} "
                f"score={rec.get('score', 0)}",
                file=sys.stderr,
            )
            out_path.write_text(
                json.dumps([done[p] for p in sorted(done)], ensure_ascii=False, indent=1) + "\n",
                encoding="utf-8",
            )

    rows = [done[p] for p in sorted(done)]
    ok = [r for r in rows if r["status"] == "ok"]
    numbers = [r["ghazal"] for r in ok]
    rising = all(b > a for a, b in zip(numbers, numbers[1:]))
    print(
        json.dumps(
            {
                "out": str(out_path),
                "pages": len(rows),
                "identified": len(ok),
                "weak": len(rows) - len(ok),
                "strictly_increasing": rising,
                "first": numbers[0] if numbers else None,
                "last": numbers[-1] if numbers else None,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
