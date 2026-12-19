#!/usr/bin/env python3
"""The one corpus builder: validation, record shape and pairing, in one place.

Two files are generated from the same two snapshots and this module is the
only code either writer shares:

    client/src/fixtures/corpus.json   scripts/app_fixtures.py   (the reviewed batch)
    server/corpus.json                scripts/server_corpus.py (the published pool)

Why one builder: the app's fixtures and the service's corpus must not drift. A
record is one `ghazal` and one `faal`; `schema` is 1; `corpus` is the snapshot
date; `title` is `null` on purpose (the UI renders «غزل شمارهٔ ۱۲» from
`number`, and Persian digits are a rendering concern, never stored —
CONVENTIONS.md). The wire contract itself lives in `specs/001-client/PLAN.md`
§4 and does not change.

Owner decision (2026-12-19), recorded here because both generators depend on
it: **`ghazal.number` equals the fal `order`** — order *n* is paired with
ghazal *n*. `data/faal-align.json` is NOT consulted; the align file is an open
investigation, not a published mapping.

Publication gate: a fal without an ISO `reviewed` date stops the run with a
non-zero exit, and so does a ghazal that is missing, has no couples, or has no
Ganjoor url. `complete: false` is a server-side exclusion only (the fal text is
known to be cut off), decided by the caller; the fixtures never select such an
order. Nothing is ever patched by hand afterwards: the two generators are the
only writers.

Input:  data/hafez.json   (pinned Ganjoor snapshot, `make data`)
        data/faal.json    (`make fal`, reviewed fal texts only)
        data/meta.json    (optional; its built_at date names the snapshot)
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any, Mapping

ROOT = Path(__file__).resolve().parents[1]
HAFEZ_JSON = ROOT / "data" / "hafez.json"
FAAL_JSON = ROOT / "data" / "faal.json"
META_JSON = ROOT / "data" / "meta.json"

SCHEMA = 1
EDITION = "ganjoor-495"
GANJOOR_ORIGIN = "https://ganjoor.net"


class CorpusError(Exception):
    """A data problem that must stop the build, never be papered over."""


def load_json(path: Path) -> Any:
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError as exc:
        raise CorpusError(f"{path.relative_to(ROOT)} is missing; run `make data` first") from exc
    except json.JSONDecodeError as exc:
        raise CorpusError(f"{path.relative_to(ROOT)} is not valid JSON: {exc}") from exc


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
    """`reviewed` must be an ISO date, or the fal does not publish."""
    if not isinstance(value, str) or not value.strip():
        raise CorpusError(f"fal order {order} has no reviewed date; reviewed text only")
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise CorpusError(f"fal order {order} reviewed={value!r} is not an ISO date") from exc


def strip_metre_name(metre: Any, number: int) -> str:
    """Ganjoor prints «feet (Arabic name)»; the wire contract carries the feet."""
    if not isinstance(metre, str) or not metre.strip():
        raise CorpusError(f"ghazal {number} has no metre; the record cannot be built")
    return metre.split(" (", 1)[0].strip()


def couplets_of(ghazal: dict[str, Any], number: int) -> list[dict[str, str]]:
    """Pair right/left hemistiches per couplet, in couplet order."""
    pairs: dict[int, dict[str, str]] = {}
    for verse in ghazal.get("verses") or []:
        index = verse.get("couplet")
        side = verse.get("hemistich")
        text = (verse.get("text_plain") or "").strip()
        if not isinstance(index, int) or side not in ("first", "second") or not text:
            raise CorpusError(f"ghazal {number} has a malformed verse: {verse!r}")
        pair = pairs.setdefault(index, {})
        if side in pair:
            raise CorpusError(f"ghazal {number} couplet {index} has two {side} hemistiches")
        pair[side] = text

    if not pairs:
        raise CorpusError(f"ghazal {number} has no couplets; `couplets` is never empty")

    couplets: list[dict[str, str]] = []
    for index in sorted(pairs):
        pair = pairs[index]
        if "first" not in pair or "second" not in pair:
            raise CorpusError(f"ghazal {number} couplet {index} is not a complete couplet")
        couplets.append({"first": pair["first"], "second": pair["second"]})
    return couplets


def ghazal_record(ghazal: dict[str, Any], number: int) -> dict[str, Any]:
    url = ghazal.get("url")
    if not isinstance(url, str) or not url.startswith("/"):
        raise CorpusError(f"ghazal {number} has no Ganjoor url; attribution needs it")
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
        raise CorpusError(f"fal order {order} has no text")
    source = fal.get("source")
    if source not in ("recovered", "authored"):
        raise CorpusError(f"fal order {order} has source={source!r}; expected recovered|authored")
    return {"text": text, "source": source, "reviewed": iso_reviewed(fal.get("reviewed"), order)}


def load_sources() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The two snapshots, loaded and typed once."""
    return load_json(HAFEZ_JSON), load_json(FAAL_JSON)


def index_ghazals(hafez: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    return {record["number"]: record for record in hafez if record.get("collection") == "ghazal"}


def index_fals(faal: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    """Fal records by `order`; the order is the ghazal number they pair with."""
    fals: dict[int, dict[str, Any]] = {}
    for record in faal:
        order = record.get("order")
        if not isinstance(order, int) or order < 1:
            raise CorpusError(f"data/faal.json has a malformed order: {record!r}")
        fals[order] = record
    return fals


def reviewed_orders(fals: Mapping[int, dict[str, Any]]) -> list[int]:
    """Orders whose fal carries a `reviewed` date, ascending. The gate."""
    return sorted(order for order, record in fals.items() if record.get("reviewed"))


def pair_record(fal: dict[str, Any], ghazals: Mapping[int, dict[str, Any]]) -> dict[str, Any]:
    """The one pairing rule: order *n* is the ghazal *n*, in one record."""
    order = fal["order"]
    ghazal = ghazals.get(order)
    if ghazal is None:
        raise CorpusError(f"data/hafez.json has no ghazal {order} to pair with fal order {order}")
    return {"ghazal": ghazal_record(ghazal, order), "faal": faal_record(fal, order)}


def build_document(corpus: str, records: list[dict[str, Any]]) -> dict[str, Any]:
    """The generated file's shape: schema, snapshot date, paired records."""
    if not records:
        raise CorpusError("the corpus has no records; a draw would have nothing to serve")
    return {"schema": SCHEMA, "corpus": corpus, "records": records}


def render(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def write_or_check(path: Path, text: str, check: bool, *, command: str) -> bool:
    """Write the file, or with --check report whether the committed bytes match."""
    rel = path.relative_to(ROOT)
    if check:
        try:
            current = path.read_text(encoding="utf-8")
        except FileNotFoundError:
            print(f"stale: {rel} is missing; run `{command}`", file=sys.stderr)
            return False
        if current != text:
            print(f"stale: {rel} differs from the generated file; run `{command}`", file=sys.stderr)
            return False
        print(f"ok: {rel}")
        return True

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(f"wrote: {rel}")
    return True
