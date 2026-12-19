#!/usr/bin/env python3
"""Build the app's fixture corpus from the repo's data snapshots.

    make app-fixtures            regenerate client/src/fixtures/corpus.json
    make app-fixtures --check    fail if the committed file would change

Why fixtures exist at all: `client/` must run and be tested without a backend,
and the same wire contract (specs/001-client/PLAN.md § 4) that the HTTP adapter
will implement is served here from a generated file. The corpus is never
bundled as JavaScript — the fixtures adapter imports this JSON, one record at a
time, and the divan itself is never shipped.

Input:  data/hafez.json   (pinned Ganjoor snapshot, `make data`)
        data/faal.json    (`make fal`, reviewed fal texts only)
        data/meta.json    (optional; its built_at date names the snapshot)
Output: client/src/fixtures/corpus.json   30 records, every reviewed fal text
        client/test/fixtures/stress.json  test-only, one 25-couplet ghazal

Owner decision (2026-12-19), recorded here because the generator depends on it:
**fixture `ghazal.number` equals the fal `order`** — order n is paired with
ghazal n. `data/faal-align.json` is NOT consulted; the align file is an open
investigation, not a published mapping. Orders 1-30 are the reviewed batch, so
they are the only fal texts allowed to reach a fixture.

Publication gate: a selected fal without an ISO `reviewed` date aborts the run
with a non-zero exit, and so does a ghazal that is missing or has no couplets.
Nothing is ever patched by hand afterwards: this file is the only writer.

`title` is `null` on purpose. The UI renders «غزل شمارهٔ ۱۲» from `number`;
Persian digits are a rendering concern and are never stored (CONVENTIONS.md).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
HAFEZ_JSON = ROOT / "data" / "hafez.json"
FAAL_JSON = ROOT / "data" / "faal.json"
META_JSON = ROOT / "data" / "meta.json"

CORPUS_OUT = ROOT / "client" / "src" / "fixtures" / "corpus.json"
STRESS_OUT = ROOT / "client" / "test" / "fixtures" / "stress.json"

SCHEMA = 1
EDITION = "ganjoor-495"
GANJOOR_ORIGIN = "https://ganjoor.net"
# The fixtures are the reviewed batch: the 30 fal texts that carry a `reviewed` date.  They
# are no longer a contiguous 1..30 — the print has no تعبیر for ghazals 5 and 12 — so the set
# is read off `data/faal.json` instead of being counted.
FIXTURE_ORDER = 30
STRESS_COUPLETS = 25

# Test-only فال for the stress fixture. Never published, never imported by app
# code: stress.json exists so layout tests can hold a 25-couplet ghazal, and no
# reviewed fal exists for the long ghazals (the reviewed batch is orders 1-30).
STRESS_FAAL_TEXT = (
    "ای صاحب فال، این متن تنها برای آزمون چیدمان نوشته شده است و بخشی از "
    "کتابخانهٔ فال نیست. اگر آن را بر صفحه دیدی، بدان که آزمون در جریان است. "
    "با این حال همان آرامش صفحه را دارد و برای سنجش اندازهٔ سطر به کار می‌آید."
)


class FixtureError(Exception):
    """A data problem that must stop the build, never be papered over."""


def load_json(path: Path) -> Any:
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError as exc:
        raise FixtureError(f"{path.relative_to(ROOT)} is missing; run `make data` first") from exc
    except json.JSONDecodeError as exc:
        raise FixtureError(f"{path.relative_to(ROOT)} is not valid JSON: {exc}") from exc


def snapshot_date() -> str:
    """The corpus snapshot date: data/meta.json's build date, else today."""
    if META_JSON.is_file():
        meta = load_json(META_JSON)
        built_at = meta.get("built_at")
        if isinstance(built_at, str):
            try:
                return datetime.fromisoformat(built_at.replace("Z", "+00:00")).date().isoformat()
            except ValueError:
                pass
    return date.today().isoformat()


def iso_reviewed(value: Any, order: int) -> str:
    """`reviewed` must be an ISO date, or the fal does not publish (R6)."""
    if not isinstance(value, str) or not value.strip():
        raise FixtureError(f"fal order {order} has no reviewed date; reviewed text only")
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise FixtureError(f"fal order {order} reviewed={value!r} is not an ISO date") from exc


def strip_metre_name(metre: Any, number: int) -> str:
    """Ganjoor prints «feet (Arabic name)»; the wire contract carries the feet."""
    if not isinstance(metre, str) or not metre.strip():
        raise FixtureError(f"ghazal {number} has no metre; the record cannot be built")
    return metre.split(" (", 1)[0].strip()


def couplets_of(ghazal: dict[str, Any], number: int) -> list[dict[str, str]]:
    """Pair right/left hemistiches per couplet, in couplet order."""
    pairs: dict[int, dict[str, str]] = {}
    for verse in ghazal.get("verses") or []:
        index = verse.get("couplet")
        side = verse.get("hemistich")
        text = (verse.get("text_plain") or "").strip()
        if not isinstance(index, int) or side not in ("first", "second") or not text:
            raise FixtureError(f"ghazal {number} has a malformed verse: {verse!r}")
        pair = pairs.setdefault(index, {})
        if side in pair:
            raise FixtureError(f"ghazal {number} couplet {index} has two {side} hemistiches")
        pair[side] = text

    if not pairs:
        raise FixtureError(f"ghazal {number} has no couplets; `couplets` is never empty")

    couplets: list[dict[str, str]] = []
    for index in sorted(pairs):
        pair = pairs[index]
        if "first" not in pair or "second" not in pair:
            raise FixtureError(f"ghazal {number} couplet {index} is not a complete couplet")
        couplets.append({"first": pair["first"], "second": pair["second"]})
    return couplets


def ghazal_record(ghazal: dict[str, Any], number: int) -> dict[str, Any]:
    url = ghazal.get("url")
    if not isinstance(url, str) or not url.startswith("/"):
        raise FixtureError(f"ghazal {number} has no Ganjoor url; attribution needs it")
    return {
        "number": number,
        "title": None,
        "metre": strip_metre_name(ghazal.get("metre"), number),
        "couplets": couplets_of(ghazal, number),
        "attribution": {"edition": EDITION, "url": f"{GANJOOR_ORIGIN}{url}"},
    }


def faal_record(fal: dict[str, Any], order: int) -> dict[str, Any]:
    text = (fal.get("text") or "").strip()
    if not text:
        raise FixtureError(f"fal order {order} has no text")
    source = fal.get("source")
    if source not in ("recovered", "authored"):
        raise FixtureError(f"fal order {order} has source={source!r}; expected recovered|authored")
    return {"text": text, "source": source, "reviewed": iso_reviewed(fal.get("reviewed"), order)}


def build_corpus() -> dict[str, Any]:
    hafez = load_json(HAFEZ_JSON)
    faal = load_json(FAAL_JSON)
    corpus = snapshot_date()

    ghazals = {record["number"]: record for record in hafez if record.get("collection") == "ghazal"}
    fals = {record["order"]: record for record in faal}

    orders = sorted(o for o, r in fals.items() if r.get("reviewed"))[:FIXTURE_ORDER]
    if len(orders) < FIXTURE_ORDER:
        raise FixtureError(
            f"only {len(orders)} reviewed fal texts; the fixtures need {FIXTURE_ORDER}"
        )

    records: list[dict[str, Any]] = []
    for order in orders:
        fal = fals[order]
        ghazal = ghazals.get(order)
        if ghazal is None:
            raise FixtureError(f"data/hafez.json has no ghazal {order} to pair with fal order {order}")
        records.append(
            {"ghazal": ghazal_record(ghazal, order), "faal": faal_record(fal, order)}
        )

    return {"schema": SCHEMA, "corpus": corpus, "records": records}


def build_stress(corpus: str) -> dict[str, Any]:
    """One test-only ghazal at the corpus maximum (25 couplets)."""
    hafez = load_json(HAFEZ_JSON)
    best: tuple[int, dict[str, Any]] | None = None
    for record in hafez:
        if record.get("collection") != "ghazal":
            continue
        count = len({verse.get("couplet") for verse in record.get("verses") or []})
        if best is None or count > best[0]:
            best = (count, record)

    if best is None:
        raise FixtureError("data/hafez.json holds no ghazal")
    count, ghazal = best
    if count != STRESS_COUPLETS:
        raise FixtureError(
            f"longest ghazal has {count} couplets, not {STRESS_COUPLETS}; "
            "the stress fixture must stay at the corpus maximum"
        )

    number = ghazal["number"]
    return {
        "schema": SCHEMA,
        "corpus": corpus,
        "ghazal": ghazal_record(ghazal, number),
        "faal": {
            "text": STRESS_FAAL_TEXT,
            "source": "authored",
            "reviewed": corpus,
        },
    }


def render(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def write_or_check(path: Path, text: str, check: bool) -> bool:
    """Write the file, or with --check report whether the committed bytes match."""
    rel = path.relative_to(ROOT)
    if check:
        try:
            current = path.read_text(encoding="utf-8")
        except FileNotFoundError:
            print(f"stale: {rel} is missing; run `make app-fixtures`", file=sys.stderr)
            return False
        if current != text:
            print(f"stale: {rel} differs from the generated fixture; run `make app-fixtures`", file=sys.stderr)
            return False
        print(f"ok: {rel}")
        return True

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(f"wrote: {rel}")
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate the app fixture corpus from data/.")
    parser.add_argument(
        "--check",
        action="store_true",
        help="do not write; exit non-zero if a committed fixture would change",
    )
    args = parser.parse_args(argv)

    try:
        corpus = build_corpus()
        stress = build_stress(corpus["corpus"])
    except FixtureError as exc:
        print(f"fixtures: {exc}", file=sys.stderr)
        return 1

    ok = write_or_check(CORPUS_OUT, render(corpus), args.check)
    ok = write_or_check(STRESS_OUT, render(stress), args.check) and ok

    if args.check and not ok:
        return 1

    print(
        f"fixtures: {len(corpus['records'])} records, corpus {corpus['corpus']}, "
        f"stress {len(stress['ghazal']['couplets'])} couplets"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
