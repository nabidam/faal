#!/usr/bin/env python3
"""Build the app's fixture corpus from the repo's data snapshots.

    make app-fixtures            regenerate client/src/fixtures/corpus.json
    make app-fixtures --check    fail if the committed file would change

Why fixtures exist at all: `client/` must run and be tested without a backend,
and the same wire contract (specs/001-client/PLAN.md § 4) that the HTTP adapter
implements is served here from a generated file. The corpus is never bundled as
JavaScript — the fixtures adapter imports this JSON, one record at a time, and
the divan itself is never shipped.

Input:  data/hafez.json   (pinned Ganjoor snapshot, `make data`)
        data/faal.json    (`make fal`, reviewed fal texts only)
        data/meta.json    (optional; its built_at date names the snapshot)
Output: client/src/fixtures/corpus.json   30 records, the reviewed batch
        client/test/fixtures/stress.json  test-only, one 25-couplet ghazal

The record shape, the validation and the pairing rule (order *n* ↔ ghazal *n*)
live in `scripts/corpus_build.py`, shared with the service's corpus writer. This
file only selects the batch and adds the test-only stress record.

Publication gate: a selected fal without an ISO `reviewed` date aborts the run
with a non-zero exit, and so does a ghazal that is missing or has no couplets.
Nothing is ever patched by hand afterwards: this file is the only writer of
these two fixtures.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

from corpus_build import (
    CorpusError,
    build_document,
    ghazal_record,
    index_fals,
    index_ghazals,
    load_sources,
    pair_record,
    render,
    reviewed_orders,
    snapshot_date,
    write_or_check,
)

ROOT = Path(__file__).resolve().parents[1]

CORPUS_OUT = ROOT / "client" / "src" / "fixtures" / "corpus.json"
STRESS_OUT = ROOT / "client" / "test" / "fixtures" / "stress.json"

# The fixtures are the reviewed batch: the fal texts that carry a `reviewed`
# date, cut to the first 30. They are not a contiguous 1..30 — the print has no
# تعبیر for ghazals 5 and 12 — so the set is read off `data/faal.json` instead
# of being counted.
FIXTURE_ORDER = 30
STRESS_COUPLETS = 25

# Test-only فال for the stress fixture. Never published, never imported by app
# code: stress.json exists so layout tests can hold a 25-couplet ghazal, and no
# reviewed fal exists for the long ghazals (the reviewed batch is the first 30).
STRESS_FAAL_TEXT = (
    "ای صاحب فال، این متن تنها برای آزمون چیدمان نوشته شده است و بخشی از "
    "کتابخانهٔ فال نیست. اگر آن را بر صفحه دیدی، بدان که آزمون در جریان است. "
    "با این حال همان آرامش صفحه را دارد و برای سنجش اندازهٔ سطر به کار می‌آید."
)


def build_corpus() -> dict[str, Any]:
    hafez, faal = load_sources()
    ghazals = index_ghazals(hafez)
    fals = index_fals(faal)

    orders = reviewed_orders(fals)[:FIXTURE_ORDER]
    if len(orders) < FIXTURE_ORDER:
        raise CorpusError(
            f"only {len(orders)} reviewed fal texts; the fixtures need {FIXTURE_ORDER}"
        )

    records = [pair_record(fals[order], ghazals) for order in orders]
    return build_document(snapshot_date(), records)


def build_stress(corpus: str) -> dict[str, Any]:
    """One test-only ghazal at the corpus maximum (25 couplets)."""
    hafez, _ = load_sources()
    best: tuple[int, dict[str, Any]] | None = None
    for record in hafez:
        if record.get("collection") != "ghazal":
            continue
        count = len({verse.get("couplet") for verse in record.get("verses") or []})
        if best is None or count > best[0]:
            best = (count, record)

    if best is None:
        raise CorpusError("data/hafez.json holds no ghazal")
    count, ghazal = best
    if count != STRESS_COUPLETS:
        raise CorpusError(
            f"longest ghazal has {count} couplets, not {STRESS_COUPLETS}; "
            "the stress fixture must stay at the corpus maximum"
        )

    number = ghazal["number"]
    return {
        "schema": 1,
        "corpus": corpus,
        "ghazal": ghazal_record(ghazal, number),
        "faal": {
            "text": STRESS_FAAL_TEXT,
            "source": "authored",
            "reviewed": corpus,
        },
    }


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
    except CorpusError as exc:
        print(f"fixtures: {exc}", file=sys.stderr)
        return 1

    command = "make app-fixtures"
    ok = write_or_check(CORPUS_OUT, render(corpus), args.check, command=command)
    ok = write_or_check(STRESS_OUT, render(stress), args.check, command=command) and ok

    if args.check and not ok:
        return 1

    print(
        f"fixtures: {len(corpus['records'])} records, corpus {corpus['corpus']}, "
        f"stress {len(stress['ghazal']['couplets'])} couplets"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
