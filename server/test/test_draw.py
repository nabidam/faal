"""Draw semantics (R2, R4): one uniform pick, `exclude` honoured, its edges calm.

Drives `server.corpus` and the ASGI callable directly — no socket, no server,
no dependency. Three facts are held here: the pick is uniform over the published
pool (a single seeded 20 000-draw run, every number reached, every share inside
five standard deviations of the flat share), a positive `exclude` is never returned, and an exhausted pool
answers the contract's `404 {"error":{"code":"no_ghazal"}}` while a malformed
`exclude` — missing, `0`, negative, decimal, signed, repeated — is ignored
rather than answered with a 400/500.

The RNG is a parameter, not a module global: the seeded `random.Random` here is
what makes the uniformity run reproducible, and the production call is the same
one with no argument.
"""

from __future__ import annotations

import asyncio
import json
import random
import unittest
from typing import Any
from unittest import mock

from server.app import CORPUS, app, excluded_number
from server.corpus import Corpus

DRAWS = 20_000
SEED = 187
SIGMAS = 5
NUMBERS = [record["ghazal"]["number"] for record in CORPUS.records]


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


def draw(query: bytes = b"") -> tuple[int, dict[str, Any], dict[str, Any]]:
    response = asyncio.run(call("/api/v1/draw", query=query))
    return response["start"]["status"], json.loads(response["body"]), response


def header_of(start: dict[str, Any], name: str) -> str:
    for key, value in start["headers"]:
        if key.lower() == name.lower().encode():
            return value.decode()
    return ""


def one_record_pool() -> Corpus:
    """The pool-of-one edge: exactly one published pair, so `exclude` can empty it."""
    return Corpus(CORPUS.schema, CORPUS.corpus, [CORPUS.records[0]])


def sequence(seed: int, count: int = 200) -> list[int]:
    rng = random.Random(seed)
    return [CORPUS.draw(rng=rng)["ghazal"]["number"] for _ in range(count)]


class UniformDrawTest(unittest.TestCase):
    """R4: one seeded run proves the pick is flat over the whole pool."""

    def test_twenty_thousand_seeded_draws_are_uniform(self) -> None:
        self.assertEqual(len(NUMBERS), CORPUS.published)
        expected = 1 / len(NUMBERS)
        counts = dict.fromkeys(NUMBERS, 0)
        rng = random.Random(SEED)
        for _ in range(DRAWS):
            drawn = CORPUS.draw(rng=rng)
            self.assertIsNotNone(drawn)
            counts[drawn["ghazal"]["number"]] += 1

        self.assertEqual(sum(counts.values()), DRAWS)
        for number, count in counts.items():
            with self.subTest(ghazal=number):
                self.assertGreater(count, 0, "every published number is reached")
                share = count / DRAWS
                self.assertLessEqual(
                    abs(share - expected),
                    SIGMAS * (expected * (1 - expected) / DRAWS) ** 0.5,
                    f"ghazal {number} landed at {share:.6f}, not {expected:.6f} ±{SIGMAS}σ",
                )

    def test_the_same_seed_replays_the_same_draws(self) -> None:
        self.assertEqual(sequence(SEED), sequence(SEED))
        self.assertNotEqual(sequence(SEED), sequence(SEED + 1))

    def test_the_production_draw_never_reseeds_per_call(self) -> None:
        with mock.patch("server.corpus.random.seed") as reseed:
            numbers = {CORPUS.draw()["ghazal"]["number"] for _ in range(200)}
        reseed.assert_not_called()
        self.assertGreater(len(numbers), 1, "the default draw varies")


class ExcludeTest(unittest.TestCase):
    """R2: the excluded number is never returned; bad input is ignored."""

    def test_sixty_draws_never_return_the_excluded_number(self) -> None:
        # R2's own number is 12, which carries no تعبیر and so sits outside the
        # pool already; the smallest published number is the exclusion that
        # really removes a record from it. Both are held to 60 draws.
        for excluded in (12, min(NUMBERS)):
            with self.subTest(exclude=excluded):
                for _ in range(60):
                    status, payload, _ = draw(f"exclude={excluded}".encode())
                    self.assertEqual(status, 200)
                    self.assertNotEqual(payload["ghazal"]["number"], excluded)
                    self.assertIn(payload["ghazal"]["number"], NUMBERS)

    def test_excluded_number_reads_one_unambiguous_positive_integer(self) -> None:
        self.assertEqual(excluded_number(b"exclude=12"), 12)
        self.assertEqual(excluded_number(b"exclude=0012"), 12)
        for query in (
            b"",
            b"other=12",
            b"exclude=",
            b"exclude=0",
            b"exclude=-3",
            b"exclude=abc",
            b"exclude=12.5",
            b"exclude=+12",
            b"exclude=%2B12",
            b"exclude=%2012",
            b"exclude=12&exclude=13",
            b"exclude=12&exclude=12",
        ):
            with self.subTest(query=query):
                self.assertIsNone(
                    excluded_number(query),
                    "a malformed or repeated exclude is ignored, never guessed at",
                )

    def test_a_malformed_exclude_is_ignored_not_an_error(self) -> None:
        for query in (
            b"",
            b"exclude=",
            b"exclude=0",
            b"exclude=-3",
            b"exclude=abc",
            b"exclude=12.5",
            b"exclude=+12",
            b"exclude=12&exclude=13",
        ):
            with self.subTest(query=query):
                status, payload, _ = draw(query)
                self.assertEqual(status, 200)
                self.assertIn(payload["ghazal"]["number"], NUMBERS)

    def test_a_repeated_exclude_is_ignored_even_when_it_would_empty_the_pool(self) -> None:
        one = one_record_pool()
        number = one.records[0]["ghazal"]["number"]
        with mock.patch("server.app.CORPUS", one):
            status, payload, _ = draw(f"exclude={number}&exclude={number}".encode())
        self.assertEqual(status, 200, "a repeated value is dropped, not resolved")
        self.assertEqual(payload["ghazal"]["number"], number)

    def test_an_exclude_outside_the_pool_changes_nothing(self) -> None:
        one = one_record_pool()
        number = one.records[0]["ghazal"]["number"]
        with mock.patch("server.app.CORPUS", one):
            status, payload, _ = draw(f"exclude={number + 1}".encode())
        self.assertEqual(status, 200)
        self.assertEqual(payload["ghazal"]["number"], number)

    def test_an_exhausted_pool_is_a_json_404_no_ghazal(self) -> None:
        one = one_record_pool()
        number = one.records[0]["ghazal"]["number"]
        with mock.patch("server.app.CORPUS", one):
            response = asyncio.run(
                call("/api/v1/draw", query=f"exclude={number}".encode())
            )
        start = response["start"]
        self.assertEqual(start["status"], 404)
        self.assertEqual(header_of(start, "content-type"), "application/json; charset=utf-8")
        self.assertEqual(header_of(start, "cache-control"), "no-store")
        payload = json.loads(response["body"])
        self.assertEqual(list(payload), ["error"])
        self.assertEqual(payload["error"]["code"], "no_ghazal")
        self.assertTrue(payload["error"]["message"])


if __name__ == "__main__":
    unittest.main()
