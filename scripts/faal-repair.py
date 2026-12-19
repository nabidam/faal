#!/usr/bin/env python3
"""Turn the OCR text of the scanned «تعبیر غزل» appendix into usable entries.

Input: the plain-text OCR of the scanned divan (default: fetched from archive.org, or a
local copy passed with --ocr). Output: draft entries, one per «تعبیر غزل» header, with a
repaired body and the provenance needed for review.

The OCR is noisy (the only public scan of this appendix is ~100 dpi), so this script does
two things only:

  1. split the text on «تعبیر غزل» headers and cut each block where the OCR turns to noise;
  2. ask an LLM to *repair* the orthography, never to add or interpret.

It does not decide which ghazal an entry belongs to, and it never marks anything reviewed.
That is the editorial pass.

Usage:
  python3 scripts/faal-repair.py --ocr /tmp/qazvini.txt --from 1 --to 30 --out data/faal-draft.json
  python3 scripts/faal-repair.py --layout data/import/scan-layout.json  # geometry-cut input
  FAAL_LLM_URL=http://127.0.0.1:30000/v1 python3 scripts/faal-repair.py ...

Environment (a git-ignored `.env` in the repo root is read first, real env wins):
  FAAL_LLM_URL   OpenAI-compatible base URL (default http://127.0.0.1:30000/v1)
  FAAL_LLM_MODEL model name (default /models/deep)
  FAAL_LLM_KEY   bearer token, sent as `Authorization: Bearer …` when set
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request


def load_env(path: pathlib.Path) -> None:
    """Read KEY=VALUE lines from a .env file; anything already in the environment wins."""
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

HEADER = re.compile(r"تعبی[ور]\s*غزل")
LATIN = re.compile(r"[A-Za-z]{2,}")
PERSIAN = re.compile(r"[\u0600-\u06FF]")

SYSTEM = (
    "تو ویراستار متن فارسی کهن هستی. متن ورودی، خروجی OCR یک چاپ سنگی است و خطا دارد: "
    "«ہ» به‌جای «ه»، «ے» به‌جای «ی»، «»» به‌جای «،»، حروف جابه‌جا، کلمات چسبیده و اعداد "
    "بی‌ربط. وظیفهٔ تو فقط بازگرداندن همان متن با نگارش درست فارسی است: بدون افزودن جمله، "
    "بدون تفسیر، بدون تغییر معنا، بدون تبدیل لحن کهن به لحن امروزی. هر جا متن خوانا نیست "
    "همان‌جا [نامعلوم] بگذار. شمارهٔ صفحه و نشانه‌های حروف‌چینی مثل (۵۱)، (or)، (Cor) را "
    "حذف کن. اگر انتهای متن به حروف پراکنده و بی‌معنی تبدیل شده، همان بخش را حذف کن و "
    "جمله را با معنای کامل به پایان ببر. اگر متن با «ای صاحب فال» آغاز می‌شود همان را "
    "کامل و درست بنویس. "
    "فقط متن نهایی را بنویس، بدون مقدمه و بدون توضیح."
)


def load_ocr(path: str | None) -> str:
    if path:
        return pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    local = pathlib.Path("/tmp/faal-research/qazvini.txt")
    if local.exists():
        return local.read_text(encoding="utf-8", errors="replace")
    raise SystemExit("pass --ocr <path> (the djvu.txt of the scanned divan)")


def split_segments(text: str) -> list[str]:
    starts = [m.start() for m in HEADER.finditer(text)]
    out = []
    for a, b in zip(starts, starts[1:] + [len(text)]):
        head = HEADER.search(text[a:b])
        out.append(text[a + head.end() : b] if head else text[a:b])
    return out


PAGE_NO = re.compile(r"[()]\s*[۰-۹0-9]{1,4}\s*[()]")


def trim(body: str) -> str:
    """Keep the prose block, stop at the printed page number or at OCR noise."""
    cut = PAGE_NO.search(body)
    if cut:  # the entry ends where the page ends; what follows is the next poem
        body = body[: cut.start()]
    body = re.sub(r"\((?:[^)]{0,14})\)", " ", body)  # (or), (Cor)
    words = re.sub(r"\s+", " ", body).strip().split(" ")
    keep: list[str] = []
    run = 0
    for w in words:
        bad = bool(LATIN.search(w)) or not PERSIAN.search(w) or len(w) <= 1
        if bad:
            run += 1
            if run >= 3:
                break
        else:
            run = 0
        keep.append(w)
    text = " ".join(keep).strip()
    return text.rstrip(" ،؛»»")


HEADING = re.compile(r"^\s*(?:تعبیر\s*غزل|تعبی[ور]\s*غزل|تعبیرغزل)\s*[:؛،.]?\s*")


def strip_heading(text: str) -> str:
    """The geometric block starts at the «تعبیر غزل» heading; that is furniture, not text."""
    return HEADING.sub("", text, count=1)


def noise(text: str) -> float:
    words = text.split()
    if not words:
        return 1.0
    bad = sum(1 for w in words if LATIN.search(w) or not PERSIAN.search(w) or len(w) <= 1)
    return round(bad / len(words), 3)


def chat(prompt: str, tries: int = 3) -> str:
    body = {
        "model": LLM_MODEL,
        "temperature": 0.1,
        "max_tokens": 1200,
        # this model thinks by default; the repair must not burn the budget on it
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
                headers={
                    "Content-Type": "application/json",
                    **({"Authorization": f"Bearer {LLM_KEY}"} if LLM_KEY else {}),
                },
            )
            with urllib.request.urlopen(req, timeout=240) as r:
                payload = json.load(r)
            content = (payload["choices"][0]["message"].get("content") or "").strip()
            if content:
                return content
        except (urllib.error.URLError, TimeoutError, OSError, KeyError) as exc:
            last = exc
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"llm failed: {last}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ocr", help="path to the OCR text of the scanned divan")
    ap.add_argument(
        "--layout",
        help="path to scan-layout.json (scripts/faal-layout.py); preferred over --ocr",
    )
    ap.add_argument("--from", dest="start", type=int, default=1)
    ap.add_argument("--to", dest="end", type=int, default=0, help="0 = all")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--out", default="data/faal-draft.json")
    args = ap.parse_args()

    if args.layout:
        pages = json.loads(pathlib.Path(args.layout).read_text(encoding="utf-8"))
        segs = [p for p in pages if p.get("fal")]
        pages_by_seq = {n: p for n, p in enumerate(segs, 1)}
        total = len(segs)
        end = args.end or total
        print(f"{total} geometric فال blocks found; repairing {args.start}..{end}", file=sys.stderr)
        picks = [(n, trim(pages_by_seq[n]["fal"])) for n in range(args.start, min(end, total) + 1)]
    else:
        text = load_ocr(args.ocr)
        segs = split_segments(text)
        pages_by_seq = {}
        total = len(segs)
        end = args.end or total
        print(f"{total} «تعبیر غزل» headers found; repairing {args.start}..{end}", file=sys.stderr)
        picks = [(n, trim(segs[n - 1])) for n in range(args.start, min(end, total) + 1)]
    picks = [(n, t) for n, t in picks if len(t) > 40]

    def work(item):
        n, raw = item
        page = pages_by_seq.get(n, {}).get("page")
        try:
            fixed = strip_heading(chat(raw))
        except Exception as exc:  # pragma: no cover
            return {"order": n, "page": page, "status": "failed", "error": str(exc), "ocr": raw}
        return {
            "order": n,
            "page": page,
            "status": "draft",
            "text": fixed,
            "ocr": raw,
            "noise": noise(raw),
            "chars": len(fixed),
            "source": "recovered",
            "reviewed": None,
        }

    entries = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for rec in pool.map(work, picks):
            entries.append(rec)
            print(
                f"  #{rec['order']:3d} {rec['status']:6s} "
                f"{rec.get('chars', 0):4d} chars",
                file=sys.stderr,
            )

    entries.sort(key=lambda r: r["order"])
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(entries, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    ok = [e for e in entries if e["status"] == "draft"]
    print(
        json.dumps(
            {
                "out": str(out),
                "entries": len(entries),
                "drafted": len(ok),
                "median_chars": sorted(e["chars"] for e in ok)[len(ok) // 2] if ok else 0,
                "median_noise": sorted(e["noise"] for e in ok)[len(ok) // 2] if ok else 0,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
