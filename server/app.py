"""The فال حافظ service: one plain ASGI callable, uvicorn only, no framework."""

from __future__ import annotations

import dataclasses
import json
import os
from pathlib import Path
from typing import Any, Mapping

HERE = Path(__file__).resolve().parent
DEFAULT_CORPUS = HERE / "corpus.json"

# The three env values the unit sets. They are read once at import, never per
# request (the corpus is one dict in memory; nothing is read from disk per
# draw).
DEFAULT_INFLIGHT = 8
DEFAULT_QUEUE_MS = 250

JSON_TYPE = "application/json; charset=utf-8"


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


# Read once at import: a malformed env value stops the process before uvicorn
# accepts a connection. The corpus itself is loaded (and validated) by
# server.corpus, the next unit's work.
settings = Settings.from_env()


def error_body(code: str, message: str) -> bytes:
    """The contract's error grammar: `{"error":{"code":…,"message":…}}`."""
    return json.dumps(
        {"error": {"code": code, "message": message}}, ensure_ascii=False
    ).encode("utf-8")


def _headers(body: bytes) -> list[tuple[bytes, bytes]]:
    return [
        (b"content-type", JSON_TYPE.encode()),
        (b"cache-control", b"no-store"),
        (b"content-length", str(len(body)).encode()),
    ]


async def app(scope: dict[str, Any], receive: Any, send: Any) -> None:
    """The ASGI callable.

    U0 is the scaffold: the callable boots, accepts uvicorn's lifespan, and
    answers every path as a contract-shaped 404 — the draw and health routes
    are the next unit's work. Nothing is logged, no client address is read, no
    cookie is set, no file is written.
    """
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

    body = error_body("unavailable", "no route is open yet; the draw endpoint lands in U1")
    await send(
        {
            "type": "http.response.start",
            "status": 404,
            "headers": _headers(body),
        }
    )
    await send({"type": "http.response.body", "body": body})
