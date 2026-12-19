"""The service's HTTP surface: the draw, health, and the JSON error grammar.

The suite drives the ASGI callable directly — no socket, no dependency, no
server. `server/corpus.json` is the committed corpus, so the record a draw
returns can be held against it byte for byte.

U1 is the walking skeleton: the routes exist, `exclude` is honoured when it is a
positive integer and ignored when it is not, and nothing is remembered. U3 owns
uniformity and the exhausted-pool 404; U4 owns the in-flight cap.
"""

from __future__ import annotations

import asyncio
import contextlib
import io
import json
import re
import time
import unittest
from typing import Any
from unittest import mock

from server.app import (
    CORPUS,
    DEFAULT_CORPUS,
    InFlightGuard,
    Settings,
    app,
    route,
)
from server.corpus import Corpus

ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
PUBLISHED = {record["ghazal"]["number"]: record for record in CORPUS.records}


async def call(
    path: str,
    *,
    method: str = "GET",
    query: bytes = b"",
    extra_headers: list[tuple[bytes, bytes]] | None = None,
) -> dict[str, Any]:
    """One request through the callable; returns the sent messages."""
    sent: list[dict[str, Any]] = []
    request = {"type": "http.request", "body": b"", "more_body": False}

    async def receive() -> dict[str, Any]:
        return request

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": query,
        "root_path": "",
        "headers": [(b"host", b"127.0.0.1:8091"), *(extra_headers or [])],
        "client": ("127.0.0.1", 41000),
        "server": ("127.0.0.1", 8091),
    }
    await app(scope, receive, send)
    return {"start": sent[0], "body": sent[1]["body"], "messages": sent}


def header_of(start: dict[str, Any], name: str) -> str:
    for key, value in start["headers"]:
        if key.lower() == name.lower().encode():
            return value.decode()
    return ""


def draw(query: bytes = b"") -> tuple[int, bytes, dict[str, Any]]:
    response = asyncio.run(call("/api/v1/draw", query=query))
    return response["start"]["status"], response["body"], response


class BootTest(unittest.TestCase):
    def test_settings_read_the_three_env_values(self) -> None:
        settings = Settings.from_env(
            {
                "FAAL_API_CORPUS": "/tmp/corpus.json",
                "FAAL_API_INFLIGHT": "2",
                "FAAL_API_QUEUE_MS": "400",
            }
        )
        self.assertEqual(str(settings.corpus), "/tmp/corpus.json")
        self.assertEqual(settings.inflight, 2)
        self.assertEqual(settings.queue_ms, 400)

    def test_settings_default_to_the_committed_corpus(self) -> None:
        settings = Settings.from_env({})
        self.assertEqual(settings.corpus, DEFAULT_CORPUS)
        self.assertGreaterEqual(settings.inflight, 1)

    def test_lifespan_starts_and_stops(self) -> None:
        sent: list[dict[str, Any]] = []
        messages = iter(
            [
                {"type": "lifespan.startup"},
                {"type": "lifespan.shutdown"},
            ]
        )

        async def receive() -> dict[str, Any]:
            return next(messages)

        async def send(message: dict[str, Any]) -> None:
            sent.append(message)

        asyncio.run(app({"type": "lifespan", "asgi": {"version": "3.0"}}, receive, send))
        self.assertEqual(
            [message["type"] for message in sent],
            ["lifespan.startup.complete", "lifespan.shutdown.complete"],
        )

    def test_boot_prints_one_line_with_the_corpus_and_count(self) -> None:
        """R12: the journal's one line names the corpus date and the published count."""
        messages = iter([{"type": "lifespan.startup"}, {"type": "lifespan.shutdown"}])

        async def receive() -> dict[str, Any]:
            return next(messages)

        async def send(message: dict[str, Any]) -> None:
            pass

        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            asyncio.run(app({"type": "lifespan", "asgi": {"version": "3.0"}}, receive, send))
        lines = [line for line in output.getvalue().splitlines() if line.strip()]
        self.assertEqual(
            lines,
            [f"faal-api: corpus {CORPUS.corpus}, {CORPUS.published} published"],
        )
        self.assertNotIn("exclude", lines[0])
        self.assertNotIn("127.0.0.1", lines[0])


class DrawTest(unittest.TestCase):
    def test_a_draw_is_the_frozen_payload_with_no_store(self) -> None:
        status, body, response = draw()
        start = response["start"]
        self.assertEqual(status, 200)
        self.assertEqual(header_of(start, "content-type"), "application/json; charset=utf-8")
        self.assertEqual(header_of(start, "cache-control"), "no-store")
        self.assertEqual(header_of(start, "content-length"), str(len(body)))

        payload = json.loads(body)
        # The frozen key order from 001 PLAN §4: no field added, renamed or moved.
        self.assertEqual(list(payload), ["schema", "corpus", "ghazal", "faal"])
        self.assertEqual(payload["schema"], 1)
        self.assertEqual(payload["corpus"], CORPUS.corpus)
        self.assertRegex(payload["corpus"], ISO_DATE)

    def test_the_draw_is_one_whole_committed_record(self) -> None:
        for _ in range(20):
            _, body, response = draw()
            self.assertEqual(response["start"]["status"], 200)
            payload = json.loads(body)
            number = payload["ghazal"]["number"]
            self.assertIn(number, PUBLISHED)
            self.assertEqual(payload["ghazal"], PUBLISHED[number]["ghazal"])
            self.assertEqual(payload["faal"], PUBLISHED[number]["faal"])
            self.assertIn(payload["faal"]["source"], ("recovered", "authored"))
            # `title` is null on purpose; the UI renders the number itself.
            self.assertIsNone(payload["ghazal"]["title"])
            self.assertTrue(payload["ghazal"]["couplets"])

    def test_health_is_the_operator_line(self) -> None:
        response = asyncio.run(call("/api/v1/health"))
        start, body = response["start"], response["body"]
        self.assertEqual(start["status"], 200)
        self.assertEqual(header_of(start, "content-type"), "application/json; charset=utf-8")
        self.assertEqual(header_of(start, "cache-control"), "no-store")

        payload = json.loads(body)
        self.assertEqual(list(payload), ["status", "schema", "corpus", "published"])
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["schema"], 1)
        self.assertEqual(payload["corpus"], CORPUS.corpus)
        self.assertEqual(payload["published"], len(CORPUS.records))
        self.assertEqual(payload["published"], 168)

    def test_head_has_the_headers_and_no_body(self) -> None:
        response = asyncio.run(call("/api/v1/draw", method="HEAD"))
        self.assertEqual(response["start"]["status"], 200)
        self.assertEqual(response["body"], b"")
        self.assertGreater(int(header_of(response["start"], "content-length")), 0)


class ExcludeTest(unittest.TestCase):
    def test_sixty_draws_never_return_the_excluded_number(self) -> None:
        seen = set()
        for _ in range(60):
            status, body, response = draw(b"exclude=12")
            self.assertEqual(status, 200)
            number = json.loads(body)["ghazal"]["number"]
            self.assertNotEqual(number, 12)
            self.assertIn(number, PUBLISHED)
            seen.add(number)
        self.assertGreater(len(seen), 1, "the draw varies")

    def test_a_malformed_exclude_is_ignored_not_an_error(self) -> None:
        for query in (
            b"",
            b"exclude=",
            b"exclude=0",
            b"exclude=-3",
            b"exclude=abc",
            b"exclude=12.5",
            b"exclude=+12",
            b"exclude=%2012",
        ):
            with self.subTest(query=query):
                status, body, response = draw(query)
                self.assertEqual(status, 200)
                self.assertEqual(response["start"]["status"], 200)
                self.assertIn(json.loads(body)["ghazal"]["number"], PUBLISHED)

    def test_an_exclude_of_the_only_record_would_404(self) -> None:
        # R2's pool-of-one edge belongs to U3; here the committed corpus proves
        # the shape of the exhausted path through the same callable.
        one = Corpus(CORPUS.schema, CORPUS.corpus, [CORPUS.records[0]])
        number = CORPUS.records[0]["ghazal"]["number"]
        self.assertIsNone(one.draw(number))


class InFlightTest(unittest.TestCase):
    """R7: the process bounds its own concurrency, and says so calmly.

    Three draws in one event loop, cap 2 (by env, through `Settings.from_env`),
    queue deadline short. The seam is `server.app.serve` — a slow produce step
    the first two hold — so nothing sleeps, nothing blocks the loop and no
    thread is involved: the third request simply waits on its own future and is
    refused when the deadline passes.
    """

    def test_a_third_concurrent_draw_gets_a_503_within_the_deadline(self) -> None:
        queue_ms = 60
        settings = Settings.from_env(
            {"FAAL_API_INFLIGHT": "2", "FAAL_API_QUEUE_MS": str(queue_ms)}
        )
        guard = InFlightGuard(settings.inflight, settings.queue_ms)
        self.assertEqual(guard.limit, 2)

        async def scenario() -> tuple[list[dict[str, Any]], float]:
            holding = asyncio.Event()
            both_inside = asyncio.Event()
            inside = 0

            async def slow_serve(path: str, query_string: bytes) -> tuple[int, bytes]:
                nonlocal inside
                inside += 1
                if inside >= 2:
                    both_inside.set()
                await holding.wait()
                return route(path, query_string)

            async def draw() -> dict[str, Any]:
                return await call("/api/v1/draw")

            with mock.patch("server.app.GUARD", guard), mock.patch(
                "server.app.serve", slow_serve
            ):
                first = asyncio.ensure_future(draw())
                second = asyncio.ensure_future(draw())
                await asyncio.wait_for(both_inside.wait(), timeout=2)
                self.assertEqual(guard.active, 2)

                started = time.perf_counter()
                third = await draw()
                elapsed = time.perf_counter() - started

                holding.set()
                held = await asyncio.wait_for(asyncio.gather(first, second), timeout=2)

            self.assertEqual(guard.active, 0)
            self.assertEqual(guard.waiting, 0)
            return [third, *held], elapsed

        responses, elapsed = asyncio.run(scenario())
        third, first, second = responses

        for response in (first, second):
            self.assertEqual(response["start"]["status"], 200)
            self.assertIn(json.loads(response["body"])["ghazal"]["number"], PUBLISHED)

        self.assertEqual(third["start"]["status"], 503)
        self.assertEqual(
            header_of(third["start"], "content-type"), "application/json; charset=utf-8"
        )
        self.assertEqual(header_of(third["start"], "cache-control"), "no-store")
        payload = json.loads(third["body"])
        self.assertEqual(list(payload), ["error"])
        self.assertEqual(payload["error"]["code"], "unavailable")
        self.assertTrue(payload["error"]["message"])
        # The deadline, not an unbounded queue: it waited, then answered.
        self.assertGreaterEqual(elapsed, queue_ms / 1000 / 2)
        self.assertLess(elapsed, 1.0)

    def test_a_single_draw_never_touches_the_queue(self) -> None:
        guard = InFlightGuard(1, 250)

        async def scenario() -> int:
            with mock.patch("server.app.GUARD", guard):
                response = await call("/api/v1/draw")
            return response["start"]["status"]

        self.assertEqual(asyncio.run(scenario()), 200)
        self.assertEqual(guard.active, 0)
        self.assertEqual(guard.waiting, 0)


class ErrorGrammarTest(unittest.TestCase):
    def test_unknown_paths_are_a_json_404(self) -> None:
        for path in ("/api/v1/unknown", "/api/v2/draw", "/", "/app/", "/api/v1/draw/"):
            with self.subTest(path=path):
                response = asyncio.run(call(path))
                start, body = response["start"], response["body"]
                self.assertEqual(start["status"], 404)
                self.assertEqual(header_of(start, "content-type"), "application/json; charset=utf-8")
                self.assertEqual(header_of(start, "cache-control"), "no-store")
                payload = json.loads(body)
                self.assertEqual(payload["error"]["code"], "unavailable")
                self.assertTrue(payload["error"]["message"])

    def test_a_non_get_is_refused_and_stays_silent(self) -> None:
        response = asyncio.run(call("/api/v1/draw", method="POST"))
        self.assertEqual(response["start"]["status"], 405)
        self.assertEqual(json.loads(response["body"])["error"]["code"], "unavailable")

    def test_no_cookie_and_no_address_echo(self) -> None:
        response = asyncio.run(call("/api/v1/draw", extra_headers=[(b"cookie", b"draw=1")]))
        names = {key.lower() for key, _ in response["start"]["headers"]}
        self.assertNotIn(b"set-cookie", names)
        self.assertNotIn(b"127.0.0.1", response["body"])
        self.assertNotIn(b"x-forwarded-for", names)

    def test_the_corpus_file_is_the_committed_one(self) -> None:
        self.assertEqual(CORPUS.published, 168)
        self.assertTrue(DEFAULT_CORPUS.is_file())


if __name__ == "__main__":
    unittest.main()
