"""The published pool: one generated file, loaded once, drawn in memory.

`server/corpus.json` is written by `scripts/server_corpus.py` (schema 1, the
snapshot date, one `{ghazal, faal}` record per reviewed pair). The service reads
it once at boot into a list of dicts; no request touches the disk and nothing is
cached or written (R12).

The loader here is deliberately shallow — U2 owns the publication gate (schema,
`reviewed` ISO, `source`, non-empty `couplets`, non-empty pool), and U3 owns the
draw's uniformity and the seed. What U1 needs is the file's own shape: a draw
can only be built from a record that has a `ghazal` and a `faal`.
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any


class CorpusError(Exception):
    """The corpus cannot be served; the process must stop, never paper over it."""


class Corpus:
    """The generated document, in memory: `schema`, `corpus` date, records."""

    __slots__ = ("schema", "corpus", "records")

    def __init__(self, schema: int, corpus: str, records: list[dict[str, Any]]) -> None:
        self.schema = schema
        self.corpus = corpus
        self.records = records

    @classmethod
    def load(cls, path: Path) -> Corpus:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError as exc:
            raise CorpusError(f"{path} is missing; run `make server-corpus`") from exc
        except (OSError, json.JSONDecodeError) as exc:
            raise CorpusError(f"{path} is not readable JSON: {exc}") from exc

        schema = document.get("schema") if isinstance(document, dict) else None
        corpus = document.get("corpus") if isinstance(document, dict) else None
        records = document.get("records") if isinstance(document, dict) else None
        if not isinstance(schema, int) or not isinstance(corpus, str):
            raise CorpusError(f"{path} has no schema/corpus header")
        if not isinstance(records, list) or not records:
            raise CorpusError(f"{path} has no records; a draw would have nothing to serve")

        for record in records:
            if (
                not isinstance(record, dict)
                or not isinstance(record.get("ghazal"), dict)
                or not isinstance(record.get("faal"), dict)
            ):
                raise CorpusError(f"{path} has a record without a ghazal and a faal")
        return cls(schema=schema, corpus=corpus, records=records)

    @property
    def published(self) -> int:
        return len(self.records)

    def draw(self, exclude: int | None = None) -> dict[str, Any] | None:
        """One record in the frozen shape, or `None` when nothing is left.

        The wire body is `{schema, corpus, ghazal, faal}` — the exact shape
        `specs/001-client/PLAN.md` §4 froze, in that key order, with the record's
        own ghazal and faal untouched. A positive `exclude` removes that number
        from the pool; `None` means the caller gave no usable value.
        """
        pool = self.records
        if exclude is not None:
            pool = [record for record in pool if record["ghazal"].get("number") != exclude]
        if not pool:
            return None
        record = random.choice(pool)
        return {
            "schema": self.schema,
            "corpus": self.corpus,
            "ghazal": record["ghazal"],
            "faal": record["faal"],
        }
