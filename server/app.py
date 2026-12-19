"""The فال حافظ service: one plain ASGI callable, uvicorn only, no framework.

Two routes, both `GET`, both `application/json` + `Cache-Control: no-store`:

    /api/v1/draw    the frozen draw payload (001-client PLAN §4), `exclude` honoured
    /api/v1/health  the operator's boot line, `{status, schema, corpus, published}`

Everything else is a contract-shaped JSON 404. The service never logs a request,
never reads the client address, sets no cookie, writes no file and keeps no draw
history (R12); the draw is one uniform index into the corpus already in memory.
"""

from __future__ import annotations

import dataclasses
import json
import os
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


async def app(scope: dict[str, Any], receive: Any, send: Any) -> None:
    """The ASGI callable. GET/HEAD only; nothing is logged or remembered."""
    if scope["type"] == "lifespan":
        while True:
            message = await receive()
            if message["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            elif message["type"] == "lifespan.shutdown":
                await send({"type": "lifespan.shutdown.complete"})
                return
            else:
                return

    if scope["type"] != "http":
        raise ValueError(f"unsupported scope type: {scope['type']!r}")

    method = scope.get("method")
    if method not in ("GET", "HEAD"):
        status, body = 405, error_body("unavailable", "only GET is open here")
    else:
        status, body = route(scope["path"], scope.get("query_string") or b"")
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
    "Corpus",
    "Settings",
    "app",
    "error_body",
    "excluded_number",
]
