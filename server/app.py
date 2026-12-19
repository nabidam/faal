"""The فال حافظ service: one plain ASGI callable, uvicorn only, no framework.

Two routes, both `GET`, both `application/json` + `Cache-Control: no-store`:

    /api/v1/draw    the frozen draw payload (001-client PLAN §4), `exclude` honoured
    /api/v1/health  the operator's boot line, `{status, schema, corpus, published}`

Everything else is a contract-shaped JSON 404. The service never logs a request,
never reads the client address, sets no cookie, writes no file and keeps no draw
history (R12); the draw is one uniform index into the corpus already in memory.

The process also bounds its own concurrency (R7): at most `FAAL_API_INFLIGHT`
draws run at once, and a request that cannot enter within `FAAL_API_QUEUE_MS`
is answered `503 {"error":{"code":"unavailable",…}}` instead of being queued
behind a flood. Both values are read once at import; the guard holds a slot
across one `await`, never across a thread, so the loop is never blocked.
"""

from __future__ import annotations

import asyncio
import dataclasses
import json
import os
from collections import deque
from pathlib import Path
from typing import Any, Mapping
from urllib.parse import parse_qs

from server.corpus import Corpus, CorpusError

HERE = Path(__file__).resolve().parent
DEFAULT_CORPUS = HERE / "corpus.json"

# The three env values the unit sets. They are read once at import, never per
# request (the corpus is one dict in memory; nothing is read from disk per
# draw).
DEFAULT_INFLIGHT = 8
DEFAULT_QUEUE_MS = 250

JSON_TYPE = "application/json; charset=utf-8"

DRAW_PATH = "/api/v1/draw"
HEALTH_PATH = "/api/v1/health"


def _int_env(environ: Mapping[str, str], name: str, default: int, minimum: int) -> int:
    raw = environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name}={raw!r} is not an integer") from exc
    if value < minimum:
        raise ValueError(f"{name}={value} is below {minimum}")
    return value


@dataclasses.dataclass(frozen=True, slots=True)
class Settings:
    """What boot needs: the corpus file, the in-flight cap, the queue deadline."""

    corpus: Path
    inflight: int
    queue_ms: int

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if environ is None else environ
        corpus = Path(env.get("FAAL_API_CORPUS") or DEFAULT_CORPUS)
        return cls(
            corpus=corpus,
            inflight=_int_env(env, "FAAL_API_INFLIGHT", DEFAULT_INFLIGHT, 1),
            queue_ms=_int_env(env, "FAAL_API_QUEUE_MS", DEFAULT_QUEUE_MS, 0),
        )


# Read once at import: a malformed env value or a corpus the loader refuses stops
# the process before uvicorn accepts a connection. Nothing is read per request.
settings = Settings.from_env()
try:
    CORPUS = Corpus.load(settings.corpus)
except CorpusError as exc:
    # One clear line, exit 1: a corpus that cannot publish must not be served.
    raise SystemExit(f"faal-api: {exc}") from exc


@dataclasses.dataclass(slots=True)
class _Waiter:
    """One queued draw: its event loop and the future its slot arrives in."""

    loop: asyncio.AbstractEventLoop
    future: asyncio.Future[None]


class InFlightGuard:
    """At most `limit` draws at once; a short queue, then a calm refusal (R7).

    A draw is one in-memory pick, so the cap is about a flood, not about work:
    past `limit` a request waits up to `queue_ms` for a departing draw to hand
    its slot over, and is answered `503 unavailable` when that deadline passes.
    The deadline is what keeps the wait bounded — nothing is queued forever and
    no socket is held behind a burst.

    The counter needs no lock: uvicorn runs one event loop, so `acquire` and
    `release` only interleave at an `await`. Slots are handed straight to the
    oldest waiter (a departing draw transfers its slot instead of freeing it),
    so a queue never spins: no polling, no sleeping, no thread.
    """

    __slots__ = ("_limit", "_queue_s", "_active", "_waiters")

    def __init__(self, limit: int, queue_ms: int) -> None:
        self._limit = limit
        self._queue_s = queue_ms / 1000
        self._active = 0
        self._waiters: deque[_Waiter] = deque()

    @property
    def limit(self) -> int:
        return self._limit

    @property
    def active(self) -> int:
        """Draws inside the guard right now."""
        return self._active

    @property
    def waiting(self) -> int:
        """Draws queued for a slot right now."""
        return len(self._waiters)

    async def acquire(self) -> bool:
        """Take a slot, or `False` when the queue deadline passes first."""
        if self._active < self._limit:
            self._active += 1
            return True

        loop = asyncio.get_running_loop()
        waiter = _Waiter(loop, loop.create_future())
        self._waiters.append(waiter)
        try:
            await asyncio.wait_for(waiter.future, self._queue_s)
        except asyncio.TimeoutError:
            if waiter.future.done() and not waiter.future.cancelled():
                # The slot arrived in the same tick as the deadline: take it.
                return True
            self._discard(waiter)
            return False
        return True

    def release(self) -> None:
        """Free a slot, handing it to the oldest waiter when there is one."""
        while self._waiters:
            waiter = self._waiters.popleft()
            if waiter.loop.is_closed():
                continue
            if waiter.future.done():
                continue  # timed out while queued: the slot is still ours to pass on
            waiter.future.set_result(None)
            return
        self._active -= 1

    def _discard(self, waiter: _Waiter) -> None:
        try:
            self._waiters.remove(waiter)
        except ValueError:
            pass


# The one guard this process has, sized from the env at import.
GUARD = InFlightGuard(settings.inflight, settings.queue_ms)


def error_body(code: str, message: str) -> bytes:
    """The contract's error grammar: `{"error":{"code":…,"message":…}}`."""
    return json.dumps(
        {"error": {"code": code, "message": message}}, ensure_ascii=False
    ).encode("utf-8")


def _json_body(payload: Any) -> bytes:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _headers(body: bytes) -> list[tuple[bytes, bytes]]:
    return [
        (b"content-type", JSON_TYPE.encode()),
        (b"cache-control", b"no-store"),
        (b"content-length", str(len(body)).encode()),
    ]


def excluded_number(query_string: bytes) -> int | None:
    """`exclude` as a positive integer, or `None` when malformed/absent.

    A malformed value is ignored, not an error (R2): the draw simply answers as
    if the reader had asked for nothing. That covers `0`, a negative, a decimal,
    a `+` sign and a value repeated in the query — one question has one answer,
    so anything ambiguous is dropped rather than guessed at.
    """
    if not query_string:
        return None
    values = parse_qs(query_string.decode("latin-1"), keep_blank_values=True).get("exclude")
    if not values or len(values) > 1:
        return None
    raw = values[0]
    if not raw.isdigit():
        return None
    number = int(raw)
    return number if number > 0 else None


def route(path: str, query_string: bytes) -> tuple[int, bytes]:
    """The whole routing table: a status and a JSON body."""
    if path == DRAW_PATH:
        draw = CORPUS.draw(excluded_number(query_string))
        if draw is None:
            return 404, error_body("no_ghazal", "the pool holds no ghazal besides the excluded one")
        return 200, _json_body(draw)

    if path == HEALTH_PATH:
        return 200, _json_body(
            {
                "status": "ok",
                "schema": CORPUS.schema,
                "corpus": CORPUS.corpus,
                "published": CORPUS.published,
            }
        )

    return 404, error_body("unavailable", "no route is open here")


async def serve(path: str, query_string: bytes) -> tuple[int, bytes]:
    """One unit of work, awaited where the guard needs a place to wait.

    `route` never awaits — the corpus is one dict in memory and a draw is one
    index into it — but the in-flight guard can only interleave at an `await`.
    So the produce step is a coroutine: the guard holds its slot across this
    await without ever blocking the loop, and a test can stand in front of it
    (a draw that holds) instead of sleeping.
    """
    return route(path, query_string)


async def respond(
    method: str | None, path: str, query_string: bytes
) -> tuple[int, bytes]:
    """One request's status and body, under the in-flight guard (R7).

    Only the draw is bounded: health stays answerable while a burst of draws is
    queued, because it is the operator's line, not the reader's.
    """
    if method not in ("GET", "HEAD"):
        return 405, error_body("unavailable", "only GET is open here")
    if path != DRAW_PATH:
        return await serve(path, query_string)

    if not await GUARD.acquire():
        return 503, error_body(
            "unavailable", "the service is busy; nothing was drawn, try again"
        )
    try:
        return await serve(path, query_string)
    finally:
        GUARD.release()


async def app(scope: dict[str, Any], receive: Any, send: Any) -> None:
    """The ASGI callable. GET/HEAD only; nothing is logged or remembered."""
    if scope["type"] == "lifespan":
        while True:
            message = await receive()
            if message["type"] == "lifespan.startup":
                # R12's one journal line: the corpus date and the published count,
                # nothing about a client, no query string, no per-request logging.
                print(
                    f"faal-api: corpus {CORPUS.corpus}, {CORPUS.published} published",
                    flush=True,
                )
                await send({"type": "lifespan.startup.complete"})
            elif message["type"] == "lifespan.shutdown":
                await send({"type": "lifespan.shutdown.complete"})
                return
            else:
                return

    if scope["type"] != "http":
        raise ValueError(f"unsupported scope type: {scope['type']!r}")

    status, body = await respond(
        scope.get("method"), scope["path"], scope.get("query_string") or b""
    )
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": _headers(body),
        }
    )
    if scope.get("method") == "HEAD":
        await send({"type": "http.response.body", "body": b""})
        return
    await send({"type": "http.response.body", "body": body})


__all__ = [
    "CORPUS",
    "DEFAULT_CORPUS",
    "GUARD",
    "Corpus",
    "InFlightGuard",
    "Settings",
    "app",
    "error_body",
    "excluded_number",
    "respond",
    "route",
    "serve",
]
