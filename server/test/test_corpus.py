"""The publication gate (R3): what the loader and the generator refuse.

Drives `server.corpus` and the ASGI callable directly — no socket, no uvicorn. A
committed corpus can lie in two ways: the generator writes a record it should
not, or someone edits the file by hand. Both are checked here: the loader
refuses every violation before the process can serve, the one builder refuses
the same shapes, and a 500-draw sample can only return a number the generated
set holds.

U3 owns uniformity, the seeded RNG and the 404's full semantics; this suite only
proves the pool is the reviewed set and the gate is real.
"""

from __future__ import annotations

import asyncio
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from typing import Any
from unittest import mock

from server.app import CORPUS, DEFAULT_CORPUS, app
from server.corpus import Corpus, CorpusError

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SOURCES = ("recovered", "authored")


async def call(path: str, *, query: bytes = b"") -> dict[str, Any]:
    """One request through the callable; the start message and the body."""
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": query,
        "root_path": "",
        "headers": [(b"host", b"127.0.0.1:8091")],
        "client": ("127.0.0.1", 41000),
        "server": ("127.0.0.1", 8091),
    }
    await app(scope, receive, send)
    return {"start": sent[0], "body": sent[-1]["body"]}


def header_of(start: dict[str, Any], name: str) -> str:
    for key, value in start["headers"]:
        if key.lower() == name.lower().encode():
            return value.decode()
    return ""


def valid_document() -> dict[str, Any]:
    """The smallest document the gate accepts: one whole, reviewed pair."""
    return {
        "schema": 1,
        "corpus": "2026-12-19",
        "records": [
            {
                "ghazal": {
                    "number": 12,
                    "title": None,
                    "metre": "مفاعلن فعلاتن مفاعلن فعلن",
                    "couplets": [{"first": "الف", "second": "ب"}],
                    "attribution": {
                        "edition": "ganjoor-495",
                        "url": "https://ganjoor.net/hafez/ghazal/sh12",
                    },
                },
                "faal": {"text": "متن", "source": "authored", "reviewed": "2026-12-19"},
            }
        ],
    }


def malformed_cases() -> list[tuple[str, dict[str, Any], str]]:
    """Every way the gate must say no, with the fragment its message carries."""
    cases: list[tuple[str, dict[str, Any], str]] = []

    def case(name: str, mutate: Any, fragment: str) -> None:
        document = valid_document()
        mutate(document, document["records"][0])
        cases.append((name, document, fragment))

    case("a missing schema", lambda d, r: d.pop("schema"), "schema")
    case("a schema that is not 1", lambda d, r: d.__setitem__("schema", 2), "schema")
    case("a missing corpus date", lambda d, r: d.pop("corpus"), "snapshot date")
    case(
        "a corpus date that is not ISO",
        lambda d, r: d.__setitem__("corpus", "16/12/2026"),
        "snapshot date",
    )
    case("an empty records list", lambda d, r: d.__setitem__("records", []), "no records")
    case(
        "a ghazal that is not an object",
        lambda d, r: r.__setitem__("ghazal", []),
        "ghazal object",
    )
    case(
        "a faal that is not an object",
        lambda d, r: r.__setitem__("faal", "text"),
        "faal object",
    )
    case(
        "a ghazal number of zero",
        lambda d, r: r["ghazal"].__setitem__("number", 0),
        "positive integer",
    )
    case(
        "a ghazal number that is a string",
        lambda d, r: r["ghazal"].__setitem__("number", "12"),
        "positive integer",
    )
    case(
        "a ghazal without couplets",
        lambda d, r: r["ghazal"].pop("couplets"),
        "couplets",
    )
    case(
        "empty couplets",
        lambda d, r: r["ghazal"].__setitem__("couplets", []),
        "couplets",
    )
    case(
        "a couplet without a second hemistich",
        lambda d, r: r["ghazal"].__setitem__("couplets", [{"first": "الف"}]),
        "couplet 1",
    )
    case(
        "a couplet that is not an object",
        lambda d, r: r["ghazal"].__setitem__("couplets", ["الف"]),
        "couplet 1",
    )
    case("a fal with empty text", lambda d, r: r["faal"].__setitem__("text", ""), "fal text")
    case(
        "a fal whose text is not a string",
        lambda d, r: r["faal"].__setitem__("text", 12),
        "fal text",
    )
    case(
        "a fal source that is not published",
        lambda d, r: r["faal"].__setitem__("source", "imported"),
        "source",
    )
    case("a fal without reviewed", lambda d, r: r["faal"].pop("reviewed"), "ISO date")
    case(
        "a fal reviewed that is not ISO",
        lambda d, r: r["faal"].__setitem__("reviewed", "not-a-date"),
        "ISO date",
    )
    return cases


class GateTest(unittest.TestCase):
    """The loader: one valid file loads, every violation raises and names it."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.directory = Path(self.tmp.name)

    def write(self, payload: Any) -> Path:
        path = self.directory / "corpus.json"
        path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        return path

    def assert_refused(self, payload: Any, fragment: str) -> None:
        path = self.write(payload)
        with self.assertRaises(CorpusError) as raised:
            Corpus.load(path)
        message = str(raised.exception)
        self.assertIn(fragment, message)
        self.assertIn("corpus.json", message, "the message names the file")

    def test_a_valid_generated_document_loads(self) -> None:
        corpus = Corpus.load(self.write(valid_document()))
        self.assertEqual(corpus.schema, 1)
        self.assertEqual(corpus.corpus, "2026-12-19")
        self.assertEqual(corpus.published, 1)

    def test_every_malformed_document_stops_the_load(self) -> None:
        for name, payload, fragment in malformed_cases():
            with self.subTest(case=name):
                self.assert_refused(payload, fragment)

    def test_a_pool_of_nulls_is_refused_not_filtered(self) -> None:
        document = valid_document()
        document["records"] = [None]
        self.assert_refused(document, "not an object")

    def test_a_missing_file_is_refused(self) -> None:
        with self.assertRaises(CorpusError) as raised:
            Corpus.load(self.directory / "absent.json")
        self.assertIn("make server-corpus", str(raised.exception))

    def test_a_file_that_is_not_json_is_refused(self) -> None:
        path = self.directory / "corpus.json"
        path.write_text("{not json", encoding="utf-8")
        with self.assertRaises(CorpusError) as raised:
            Corpus.load(path)
        self.assertIn("not readable JSON", str(raised.exception))


class BootTest(unittest.TestCase):
    """A refused corpus stops the process, with one line, before it serves."""

    def test_a_rejected_corpus_exits_non_zero_before_serving(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "corpus.json"
            document = valid_document()
            document["records"][0]["faal"]["reviewed"] = "not-a-date"
            path.write_text(json.dumps(document, ensure_ascii=False), encoding="utf-8")
            env = {**os.environ, "FAAL_API_CORPUS": str(path)}
            result = subprocess.run(
                [sys.executable, "-c", "import server.app"],
                cwd=ROOT,
                env=env,
                capture_output=True,
                text=True,
                timeout=60,
            )
        self.assertEqual(result.returncode, 1)
        self.assertIn("faal-api:", result.stderr)
        self.assertIn("expected an ISO date", result.stderr)
        self.assertNotIn("Traceback", result.stderr, "the failure is one clear line")


def load_builder() -> Any:
    """`scripts/corpus_build.py`, loaded by path: the generator's one gate."""
    spec = importlib.util.spec_from_file_location(
        "corpus_build_under_test", ROOT / "scripts" / "corpus_build.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class GeneratorGateTest(unittest.TestCase):
    """`make server-corpus` enforces the same rules on what it builds."""

    def setUp(self) -> None:
        self.builder = load_builder()

    def test_the_builder_accepts_a_whole_reviewed_pair(self) -> None:
        document = self.builder.build_document("2026-12-19", valid_document()["records"])
        self.assertEqual(document["schema"], 1)
        self.assertEqual(document["corpus"], "2026-12-19")
        self.assertEqual(len(document["records"]), 1)

    def test_the_builder_refuses_what_the_loader_refuses(self) -> None:
        for name, payload, fragment in malformed_cases():
            with self.subTest(case=name):
                with self.assertRaises(self.builder.CorpusError) as raised:
                    self.builder.validate_document(payload)
                self.assertIn(fragment, str(raised.exception))

    def test_an_unreviewed_record_is_never_written(self) -> None:
        record = valid_document()["records"][0]
        record["faal"].pop("reviewed")
        with self.assertRaises(self.builder.CorpusError) as raised:
            self.builder.build_document("2026-12-19", [record])
        self.assertIn("ISO date", str(raised.exception))

    def test_an_empty_pool_is_refused_at_build_time(self) -> None:
        with self.assertRaises(self.builder.CorpusError):
            self.builder.build_document("2026-12-19", [])

    def test_check_fails_a_stale_or_hand_edited_committed_file(self) -> None:
        """`--check` compares bytes and writes nothing; divergence is a failure."""
        path = ROOT / "server" / "corpus.json"
        committed = path.read_text(encoding="utf-8")
        with redirect_stderr(io.StringIO()), redirect_stdout(io.StringIO()):
            self.assertTrue(
                self.builder.write_or_check(
                    path, committed, True, command="make server-corpus"
                )
            )
        stderr = io.StringIO()
        with redirect_stderr(stderr), redirect_stdout(io.StringIO()):
            fresh = self.builder.write_or_check(
                path,
                self.builder.render(valid_document()),
                True,
                command="make server-corpus",
            )
        self.assertFalse(fresh)
        self.assertIn("stale", stderr.getvalue())


class CommittedPoolTest(unittest.TestCase):
    """The committed corpus is the reviewed set, and nothing else."""

    def test_the_committed_corpus_passes_the_gate(self) -> None:
        corpus = Corpus.load(DEFAULT_CORPUS)
        self.assertEqual(corpus.schema, 1)
        self.assertRegex(corpus.corpus, ISO_DATE)
        self.assertEqual(corpus.published, 168)
        for record in corpus.records:
            self.assertIn(record["faal"]["source"], SOURCES)
            self.assertRegex(record["faal"]["reviewed"], ISO_DATE)
            self.assertTrue(record["ghazal"]["couplets"])

    def test_the_pool_is_reviewed_pairs_with_a_complete_text(self) -> None:
        hafez = json.loads((DATA / "hafez.json").read_text(encoding="utf-8"))
        fals = json.loads((DATA / "faal.json").read_text(encoding="utf-8"))
        ghazals = {record["number"] for record in hafez if record.get("collection") == "ghazal"}
        expected = sorted(
            fal["order"]
            for fal in fals
            if fal.get("reviewed")
            and fal.get("complete") is not False
            and fal["order"] in ghazals
        )
        published = [record["ghazal"]["number"] for record in CORPUS.records]
        self.assertEqual(published, expected, "order n pairs with ghazal n, ascending")
        self.assertEqual(len(published), 168)

    def test_an_unreviewed_or_incomplete_pair_never_publishes(self) -> None:
        fals = json.loads((DATA / "faal.json").read_text(encoding="utf-8"))
        published = {record["ghazal"]["number"] for record in CORPUS.records}
        unreviewed = {fal["order"] for fal in fals if not fal.get("reviewed")}
        incomplete = {fal["order"] for fal in fals if fal.get("complete") is False}
        self.assertTrue(unreviewed, "the source really holds an unreviewed fal")
        self.assertTrue(incomplete, "the source really holds a cut-off fal")
        self.assertFalse(published & unreviewed)
        self.assertFalse(published & incomplete)


class PublishedDrawTest(unittest.TestCase):
    """A draw can only be a number the generated set holds."""

    def test_500_draws_are_all_in_the_generated_set(self) -> None:
        published = {record["ghazal"]["number"] for record in CORPUS.records}
        for _ in range(500):
            draw = CORPUS.draw()
            self.assertIsNotNone(draw)
            self.assertIn(draw["ghazal"]["number"], published)

    def test_an_excluded_number_is_never_drawn(self) -> None:
        published = {record["ghazal"]["number"] for record in CORPUS.records}
        # Ghazals 5 and 12 have no تعبیر, so they are not in the pool; the
        # exclusion is exercised on a number the pool really holds.
        number = min(published)
        for _ in range(60):
            draw = CORPUS.draw(number)
            self.assertIsNotNone(draw)
            self.assertNotEqual(draw["ghazal"]["number"], number)

    def test_an_exhausted_pool_is_a_404_no_ghazal(self) -> None:
        first = CORPUS.records[0]
        one = Corpus(CORPUS.schema, CORPUS.corpus, [first])
        number = first["ghazal"]["number"]
        self.assertIsNone(one.draw(number))
        with mock.patch("server.app.CORPUS", one):
            response = asyncio.run(call("/api/v1/draw", query=f"exclude={number}".encode()))
        self.assertEqual(response["start"]["status"], 404)
        self.assertEqual(header_of(response["start"], "cache-control"), "no-store")
        payload = json.loads(response["body"])
        self.assertEqual(payload["error"]["code"], "no_ghazal")
        self.assertTrue(payload["error"]["message"])


if __name__ == "__main__":
    unittest.main()
