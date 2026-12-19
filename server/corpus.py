"""The published pool: one generated file, loaded once, drawn in memory.

`server/corpus.json` is written by `scripts/server_corpus.py` (schema 1, the
snapshot date, one `{ghazal, faal}` record per reviewed pair). The service reads
it once at boot into a list of dicts; no request touches the disk and nothing is
cached or written (R12).

The loader is the publication gate (R3): it refuses the whole file unless the
schema is 1, the snapshot date is ISO, the pool is not empty, and every record
carries a positive `ghazal.number`, a non-empty whole `couplets` list, a real
`faal.text`, a `faal.source` of `recovered`/`authored` and an ISO
`faal.reviewed`. `scripts/corpus_build.py` enforces the same rules on what the
generator builds, so a hand-edited or half-built corpus can never be served: the
process stops before uvicorn accepts a connection.
"""

from __future__ import annotations

import json
import random
from datetime import date
from pathlib import Path
from typing import Any

# The only two provenances a fal may carry.
SOURCES = ("recovered", "authored")


class CorpusError(Exception):
    """The corpus cannot be served; the process must stop, never paper over it."""


def _is_iso_date(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def _validate_record(record: Any, position: int, path: Path) -> None:
    where = f"{path} record {position}"
    if not isinstance(record, dict):
        raise CorpusError(f"{where} is not an object")
    ghazal = record.get("ghazal")
    faal = record.get("faal")
    if not isinstance(ghazal, dict):
        raise CorpusError(f"{where} has no ghazal object")
    if not isinstance(faal, dict):
        raise CorpusError(f"{where} has no faal object")

    number = ghazal.get("number")
    if not isinstance(number, int) or isinstance(number, bool) or number < 1:
        raise CorpusError(f"{where} has ghazal.number={number!r}; expected a positive integer")
    where = f"{path} record {position} (ghazal {number})"

    couplets = ghazal.get("couplets")
    if not isinstance(couplets, list) or not couplets:
        raise CorpusError(f"{where} has no couplets; `couplets` is never empty")
    for order, couplet in enumerate(couplets, start=1):
        if not isinstance(couplet, dict):
            raise CorpusError(f"{where} couplet {order} is not an object")
        for side in ("first", "second"):
            text = couplet.get(side)
            if not isinstance(text, str) or not text.strip():
                raise CorpusError(f"{where} couplet {order} has no {side} hemistich")

    text = faal.get("text")
    if not isinstance(text, str) or not text.strip():
        raise CorpusError(f"{where} has no fal text")
    source = faal.get("source")
    if source not in SOURCES:
        raise CorpusError(f"{where} has source={source!r}; expected recovered|authored")
    if not _is_iso_date(faal.get("reviewed")):
        raise CorpusError(f"{where} has reviewed={faal.get('reviewed')!r}; expected an ISO date")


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

        if not isinstance(document, dict):
            raise CorpusError(
                f"{path} is not a corpus document; expected schema, corpus and records"
            )
        schema = document.get("schema")
        corpus = document.get("corpus")
        records = document.get("records")
        if schema != 1 or isinstance(schema, bool):
            raise CorpusError(f"{path} schema={schema!r}; the corpus schema must be 1")
        if not _is_iso_date(corpus):
            raise CorpusError(f"{path} corpus={corpus!r}; expected an ISO snapshot date")
        if not isinstance(records, list) or not records:
            raise CorpusError(f"{path} publishes no records; a draw would have nothing to serve")

        for position, record in enumerate(records, start=1):
            _validate_record(record, position, path)
        return cls(schema=schema, corpus=corpus, records=records)

    @property
    def published(self) -> int:
        return len(self.records)

    def draw(
        self, exclude: int | None = None, rng: random.Random | None = None
    ) -> dict[str, Any] | None:
        """One record in the frozen shape, or `None` when nothing is left.

        The wire body is `{schema, corpus, ghazal, faal}` — the exact shape
        `specs/001-client/PLAN.md` §4 froze, in that key order, with the record's
        own ghazal and faal untouched. A positive `exclude` removes that number
        from the pool; `None` means the caller gave no usable value.

        The pick is uniform (R4): one `randrange` over the filtered pool, no
        weighting and no clock. `rng` is the injectable seam — a seeded
        `random.Random` in tests, the stdlib module's own instance (seeded once
        at import) in production. Nothing is reseeded per request and no module
        global is swapped, so the default call is the same in every process.
        """
        pool = self.records
        if exclude is not None:
            pool = [record for record in pool if record["ghazal"].get("number") != exclude]
        if not pool:
            return None
        chooser = random if rng is None else rng
        record = pool[chooser.randrange(len(pool))]
        return {
            "schema": self.schema,
            "corpus": self.corpus,
            "ghazal": record["ghazal"],
            "faal": record["faal"],
        }
