"""U0 smoke: the callable boots and every path is a contract-shaped 404.

The suite drives the ASGI callable directly — no socket, no dependency, no
server. Later units extend it with the draw and health routes and the in-flight
cap; this file exists now so `make verify-server` has something real to run.
"""

from __future__ import annotations

import asyncio
import json
import unittest
from typing import Any

from server.app import DEFAULT_CORPUS, Settings, app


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


class NotFoundTest(unittest.TestCase):
    def test_a_draw_is_a_json_404(self) -> None:
        response = asyncio.run(call("/api/v1/draw", query=b"exclude=12"))
        start, body = response["start"], response["body"]
        self.assertEqual(start["status"], 404)
        self.assertEqual(header_of(start, "content-type"), "application/json; charset=utf-8")
        self.assertEqual(header_of(start, "cache-control"), "no-store")
        payload = json.loads(body)
        self.assertEqual(payload["error"]["code"], "unavailable")
        self.assertTrue(payload["error"]["message"])

    def test_every_path_is_closed_at_u0(self) -> None:
        for path in ("/api/v1/health", "/", "/app/", "/api/v1/unknown"):
            with self.subTest(path=path):
                response = asyncio.run(call(path))
                self.assertEqual(response["start"]["status"], 404)

    def test_no_cookie_and_no_address_echo(self) -> None:
        response = asyncio.run(call("/api/v1/draw", extra_headers=[(b"cookie", b"draw=1")]))
        names = {key.lower() for key, _ in response["start"]["headers"]}
        self.assertNotIn(b"set-cookie", names)
        self.assertNotIn(b"127.0.0.1", response["body"])


if __name__ == "__main__":
    unittest.main()
