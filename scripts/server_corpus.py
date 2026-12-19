#!/usr/bin/env python3
"""Build `server/corpus.json` — the pool the draw endpoint serves.

    make server-corpus          regenerate server/corpus.json
    make server-corpus-check    fail if the committed file is stale or hand-edited

The published pool is **reviewed ∩ has a ghazal ∩ `complete != false`**, paired
by the one rule (order *n* ↔ ghazal *n*) and validated by the one builder in
`scripts/corpus_build.py` — the same code that writes the app's fixtures. A
reviewed fal whose text is known to be cut off (`complete: false`) or whose
ghazal is absent stays out of the pool; it is never patched by hand. The
document is passed through `validate_document` before it is rendered, so a
generator bug stops the run instead of writing a corpus the service's loader
would refuse at boot.

The service loads this file read-only at boot (one dict, no database, no
per-request file read). `server/corpus.json` is generated and committed: this
script is its only writer, and `--check` is what CI and `make verify-server`
run.

Input:  data/hafez.json, data/faal.json, data/meta.json   (`make data`, `make fal`)
Output: server/corpus.json   (schema 1, snapshot date, paired records)
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from corpus_build import (
    CorpusError,
    build_document,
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
CORPUS_OUT = ROOT / "server" / "corpus.json"


def build_pool() -> tuple[dict, int]:
    """The generated document and how many reviewed pairs were left out."""
    hafez, faal = load_sources()
    ghazals = index_ghazals(hafez)
    fals = index_fals(faal)

    records = []
    left_out = 0
    for order in reviewed_orders(fals):
        fal = fals[order]
        # The publication rule, in one place: a cut-off text or a missing
        # ghazal is not served, and the run still succeeds as long as
        # something publishes.
        if fal.get("complete") is False or order not in ghazals:
            left_out += 1
            continue
        records.append(pair_record(fal, ghazals))

    if not records:
        raise CorpusError(
            "the published pool is empty: no reviewed fal with a ghazal and a complete text"
        )
    return build_document(snapshot_date(), records), left_out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate server/corpus.json from data/.")
    parser.add_argument(
        "--check",
        action="store_true",
        help="do not write; exit non-zero if the committed corpus would change",
    )
    args = parser.parse_args(argv)

    try:
        document, left_out = build_pool()
    except CorpusError as exc:
        print(f"server-corpus: {exc}", file=sys.stderr)
        return 1

    wrote = write_or_check(
        CORPUS_OUT, render(document), args.check, command="make server-corpus"
    )
    if args.check and not wrote:
        return 1

    print(
        f"server-corpus: {len(document['records'])} published records, "
        f"corpus {document['corpus']}, {left_out} reviewed fal text(s) left out "
        "(incomplete or no ghazal)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
