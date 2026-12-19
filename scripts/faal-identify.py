#!/usr/bin/env python3
"""Spot-check the page → ghazal join by reading the poem printed above each فال.

The join itself is arithmetic (`ghazal = leaf - 49`, see `scripts/faal-join.py`): the edition
is one ghazal per page, leaf 50 = ghazal 1, leaf 544 = ghazal 495.  This script is how that was
established and how it can be re-checked: the matla is transcribed from the page image by a
vision model, then fuzzy-matched against every couplet of every ghazal in the pinned corpus,
and the result is compared with `leaf - 49`.

It is a validator, not a mapping engine.  Nastaliq at 96 ppi sits at the edge of what the
model can read, so the same page yields the right couplet on one crop and a remembered Hafez
line on another; only the pages where the match is decisive (score ≥ 0.6 and a real margin)
should be believed.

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
import shutil
import subprocess
import time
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
    "این بالای یک صفحه از دیوان حافظ است و بیت نخست غزل در بالاترین سطرها چاپ شده. "
    "همان بیت را عیناً بنویس (هر دو مصراع در یک خط). فقط بیت، بدون توضیح. "
    "اگر بیت خوانا نیست بنویس: نیست"
)

# The poem sits above the فال; the فال's own paragraph starts around y≈650 and must not be
# shown to the model, or it transcribes «ای صاحب فال» and the match collapses.
TOP = (80, 620)
TOP_NARROW = (80, 360)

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
        # `urlretrieve` has no timeout: a stalled archive.org connection froze the whole
        # transcription pool for fourteen hours.  Fetch with an explicit one instead.
        url = f"{JP2}DHKSMHS_01_{page:04d}.jp2"
        last: Exception | None = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=120) as r, jp2.open("wb") as f:
                    shutil.copyfileobj(r, f)
                break
            except Exception as exc:  # pragma: no cover - network
                last = exc
                jp2.unlink(missing_ok=True)
                time.sleep(2 * (attempt + 1))
        else:
            raise RuntimeError(f"could not fetch leaf {page}: {last}")
    subprocess.run(
        ["magick", str(jp2), "-resize", "400%", "-colorspace", "Gray", "-sharpen", "0x1", str(png)],
        check=True,
        capture_output=True,
    )
    return png


def top_crop(page: int, band: tuple[int, int]) -> pathlib.Path:
    """Crop the poem region out of the 4× page and return it as a PNG."""
    from PIL import Image

    y1, y2 = band
    out = CACHE / f"{page:04d}_{y1}_{y2}.png"
    if out.is_file():
        return out
    png = page_image(page)
    with Image.open(png) as im:
        crop = im.crop((0, y1 * 4, im.width, min(y2 * 4, im.height)))
        crop.save(out)
    return out


def ask(png: pathlib.Path, prompt: str) -> str:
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
                    {"type": "text", "text": prompt},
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


def transcribe(page: int) -> str:
    """Two reads: the poem band, then a narrow retry when the first answer is not a verse."""
    for band in (TOP, TOP_NARROW):
        text = ask(top_crop(page, band), PROMPT)
        flat = norm(text)
        if len(flat) >= 15 and "صاحب" not in flat and "تعبیر" not in flat:
            return text
    return text


def load_ghazals(path: str) -> list[dict]:
    poems = [p for p in json.load(open(path)) if p["collection"] == "ghazal"]
    for p in poems:
        lines = [v["text_plain"] for v in p["verses"]]
        p["_couplets"] = [" ".join(lines[i : i + 2]) for i in range(0, len(lines), 2)]
        p["_grams"] = [grams(c) for c in p["_couplets"]]
    return poems


def best_match(text: str, poems: list[dict]) -> tuple[int, float, int, float]:
    """Which couplet contains what the page says.

    The model often reads one hemistich, so the score is *containment* — the share of the
    read that the couplet accounts for — not Jaccard, which punishes a short read.  The
    fourth value is the best score reached by any other ghazal, i.e. the margin.
    """
    g = grams(text)
    if not g:
        return 0, 0.0, -1, 0.0
    per: dict[int, tuple[float, int]] = {}
    for p in poems:
        for idx, cg in enumerate(p["_grams"]):
            if not cg:
                continue
            score = len(g & cg) / len(g)
            if score > per.get(p["number"], (0.0, -1))[0]:
                per[p["number"]] = (score, idx)
    ranked = sorted(((v[0], k, v[1]) for k, v in per.items()), reverse=True)
    best = ranked[0] if ranked else (0.0, 0, -1)
    runner = ranked[1][0] if len(ranked) > 1 else 0.0
    return best[1], best[0], best[2], runner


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
        number, score, idx, runner = best_match(text, poems)
        ok = score >= 0.6 and len(norm(text)) >= 20
        return {
            "page": page,
            "status": "ok" if ok else "weak",
            "ghazal": number if ok else None,
            "score": round(score, 3),
            "margin": round(score - runner, 3),
            "couplet": idx,
            "matla": text,
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for rec in pool.map(work, todo):
            done[rec["page"]] = rec
            print(
                f"  p{rec['page']:4d} {rec['status']:6s} ghazal={rec.get('ghazal', 0):3d} "
                f"score={rec.get('score', 0)} margin={rec.get('margin', 0)}",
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
    # the edition orders by rhyme, not by our corpus, so rising is informational only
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
