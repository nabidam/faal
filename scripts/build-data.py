#!/usr/bin/env python3
"""Build data/hafez.json from a pinned ganjoor-data snapshot.

The repo is a static export of Ganjoor's poetry database, served over jsDelivr:

    https://cdn.jsdelivr.net/gh/ganjoor/ganjoor-data@<sha>/poets/hafez/...

We pin a commit (never @main) so a rebuild is reproducible, and we fetch only the
Hafez subtree (the full repo is ~1 GB).

Output:
  data/hafez.json   one record per poem, with vocalized and plain text
  data/meta.json    pin, fetch time, counts, per-collection totals

Usage:
  python3 scripts/build-data.py                # use PINNED_SHA
  python3 scripts/build-data.py --sha <sha>    # rebuild against another snapshot
  python3 scripts/build-data.py --offline DIR   # read from a local mirror of the tree
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

REPO = "ganjoor/ganjoor-data"
PINNED_SHA = "0a5a4da0d1b57e635750e869a347506bf093a602"
POET = "hafez"

# collection slug in the snapshot -> Persian label
COLLECTIONS = [
    ("ghazal", "غزلیات"),
    ("ghete", "قطعات"),
    ("robaee2", "رباعیات"),
    ("ghaside", "قصاید"),
    ("montasab", "اشعار منتسب"),
]

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data"

# Arabic presentation forms and diacritics that Ganjoor keeps for recitation.
DIACRITICS = re.compile("[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
ARABIC_FORMS = str.maketrans({"ي": "ی", "ك": "ک", "ة": "ه", "ٱ": "ا", "أ": "ا", "إ": "ا", "ٲ": "ا"})
SPACES = re.compile(r"[ \t\u00a0\u2000-\u200b]+")


def fetch(url: str, tries: int = 5) -> bytes:
    """Fetch via jsDelivr, falling back to raw.githubusercontent (CDN can 403 on bursts)."""
    candidates = [url]
    prefix = f"https://cdn.jsdelivr.net/gh/{REPO}@"
    if url.startswith(prefix):
        sha, _, path = url[len(prefix) :].partition("/")
        if path:
            candidates.append(f"https://raw.githubusercontent.com/{REPO}/{sha}/{path}")

    last: Exception | None = None
    for attempt in range(tries):
        for candidate in candidates:
            try:
                req = urllib.request.Request(candidate, headers={"User-Agent": "faal-data-builder/1"})
                with urllib.request.urlopen(req, timeout=45) as r:
                    return r.read()
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last = exc
        time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"failed to fetch {url}: {last}")


def plain(text: str) -> str:
    """Display form: no diacritics, Persian letter forms, single spaces."""
    out = text.translate(ARABIC_FORMS)
    out = DIACRITICS.sub("", out)
    out = SPACES.sub(" ", out).strip()
    return out


def load(url: str, offline: pathlib.Path | None, rel: str) -> dict:
    if offline is not None:
        return json.loads((offline / rel).read_text(encoding="utf-8"))
    return json.loads(fetch(f"{url}/{rel}"))


def build_poem(doc: dict, collection: str, label: str, slug: str, sha: str, url: str) -> dict:
    verses = []
    for v in doc.get("Verses") or []:
        text = (v.get("Text") or "").strip()
        if not text:
            continue
        verses.append(
            {
                "order": v.get("VOrder"),
                "couplet": v.get("CoupletIndex", 0),
                "hemistich": "first" if v.get("Position") == "Right" else "second",
                "section": v.get("SectionIndex1", 0),
                "text_vocalized": text,
                "text_plain": plain(text),
            }
        )

    metre = (doc.get("Metre") or {}).get("Rhythm")

    return {
        "id": doc.get("Id"),
        "slug": slug,
        "collection": collection,
        "collection_label": label,
        "number": int(re.sub(r"\D", "", doc.get("Title") or "") or 0),
        "title": doc.get("Title"),
        "full_title": doc.get("FullTitle"),
        "url": doc.get("FullUrl"),
        "rhyme_letters": doc.get("RhymeLetters"),
        "metre": metre,
        "summary": (doc.get("PoemSummary") or "").strip() or None,
        "sections": [
            {
                "index": s.get("Index"),
                "number": s.get("Number"),
                "type": s.get("SectionType"),
                "verse_type": s.get("VerseType"),
            }
            for s in doc.get("Sections") or []
        ],
        "verses": verses,
        "couplets": (max((v["couplet"] for v in verses), default=-1) + 1) or 0,
        "tags": [
            {
                "name": t.get("Name"),
                "url": t.get("UrlSlug"),
                "weight": t.get("Weight"),
            }
            for t in doc.get("LiteraryTags") or []
        ],
        "provenance": {
            "text": f"{REPO}@{sha}/poets/{POET}/{collection}/{slug}.json",
            "edition": f"ganjoor-{collection}",
            "source_name": doc.get("SourceName"),
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sha", default=PINNED_SHA, help="ganjoor-data commit to pin")
    ap.add_argument("--offline", type=pathlib.Path, help="local mirror of the tree")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    base = args.offline or f"https://cdn.jsdelivr.net/gh/{REPO}@{args.sha}"
    base = str(base).rstrip("/")

    poems: list[dict] = []
    counts: dict[str, int] = {}
    failures: list[str] = []

    for collection, label in COLLECTIONS:
        rel = f"poets/{POET}/{collection}/_cat.json"
        cat = load(base, args.offline, rel)
        entries = []
        for p in cat.get("Poems") or []:
            slug = (p.get("FullUrl") or "").rstrip("/").split("/")[-1]
            if slug:
                entries.append((slug, p.get("Title")))
        counts[collection] = len(entries)

        def work(item):
            slug, _ = item
            rel_poem = f"poets/{POET}/{collection}/{slug}.json"
            try:
                doc = load(base, args.offline, rel_poem)
            except Exception as exc:  # pragma: no cover
                failures.append(f"{collection}/{slug}: {exc}")
                return None
            return build_poem(doc, collection, label, slug, args.sha, rel_poem)

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            for record in pool.map(work, entries):
                if record is not None:
                    poems.append(record)

    poems.sort(key=lambda r: (r["collection"], r["number"], r["id"] or 0))

    OUT_DIR.mkdir(exist_ok=True)
    (OUT_DIR / "hafez.json").write_text(
        json.dumps(poems, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    meta = {
        "repo": REPO,
        "pinned_sha": args.sha,
        "poet": POET,
        "built_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "counts": counts,
        "total": len(poems),
        "verses": sum(len(p["verses"]) for p in poems),
        "failures": failures,
        "license": "poem text is public domain (Hafez, d. 1390); compilation by ganjoor.net",
    }
    (OUT_DIR / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )

    print(json.dumps(meta, ensure_ascii=False, indent=1))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
