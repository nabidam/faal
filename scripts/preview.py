#!/usr/bin/env python3
"""Local preview of the real site: `client/dist` at `/`, with the API proxied.

    make preview                 # python3 scripts/preview.py --compress
    python3 scripts/preview.py   # same, without gzip

The point is to reproduce, locally and with no nginx, the three things that
make production different from a plain static directory:

1. **The URL space.** `client/dist` is the whole site: `/` is the app, a
   missing `/_astro/...` is a real 404 (never the page as HTML), and the old
   `/app` links answer 301 to `/`.
2. **The production policy.** Every response carries the security headers from
   `deploy/nginx/faal.navidam.ir.conf`, so inline `<style>` and markup `style`
   attributes fail here exactly as they fail in production.
3. **The API door.** `/api/v1/*` is proxied to the draw service (the systemd
   unit's `127.0.0.1:8091`, or `FAAL_API_ORIGIN` for `make verify-server`), with
   `Cache-Control: no-store`, the same security headers and the contract's JSON
   `503 {"error":{"code":"unavailable"}}` when nothing is listening. Nothing
   outside `/api/v1/` is proxied.

Deviation, on purpose: `upgrade-insecure-requests` is left out. Production is
HTTPS; this server is plain HTTP on localhost, where that directive would
rewrite every relative subresource to https and break the page. Everything else
— CSP, nosniff, referrer policy, frame options, permissions, COOP — is the
production value. HSTS is omitted for the same reason (it is HTTPS-only).

Gzip (`--compress`) covers the types nginx compresses on the live site, and is
what `npm run size` measures against.
"""

from __future__ import annotations

import argparse
import gzip
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "client" / "dist"
AUDIO_ROOT = ROOT / "audio"
AUDIO_PREFIX = "/audio/"

# The draw service, proxied exactly as nginx proxies it in production: same
# origin, `/api/v1/*` only, `Cache-Control: no-store`, and the contract's
# `503 {"error":{"code":"unavailable"}}` JSON when nothing is listening.
# `FAAL_API_ORIGIN` lets `make verify-server` point the preview at the
# ephemeral uvicorn it started; the default is the systemd unit's port.
API_PREFIX = "/api/v1"
DEFAULT_API_ORIGIN = "http://127.0.0.1:8091"
API_TIMEOUT = 5.0

CSP = (
    "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "
    "img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self'; "
    "connect-src 'self'; manifest-src 'self'"
)

SECURITY_HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}

CONTENT_TYPES = {
    ".avif": "image/avif",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".woff2": "font/woff2",
    ".xml": "application/xml; charset=utf-8",
}

COMPRESSIBLE = (
    "text/",
    "application/json",
    "application/javascript",
    "application/manifest+json",
    "application/xml",
    "image/svg+xml",
)


def content_type(path: Path) -> str:
    return CONTENT_TYPES.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"


class PreviewHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "faal-preview"
    sys_version = ""

    compress = False
    api_origin = DEFAULT_API_ORIGIN

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self.respond(send_body=True)

    def do_HEAD(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self.respond(send_body=False)

    # -- routing ------------------------------------------------------------

    def respond(self, *, send_body: bool) -> None:
        split = urlsplit(self.path)
        path = unquote(split.path)
        query = f"?{split.query}" if split.query else ""

        if path == API_PREFIX or path.startswith(f"{API_PREFIX}/"):
            self.proxy(split, send_body)
            return

        # The app left `/app/` for the root; old links keep working.
        if path == "/app" or path.startswith("/app/"):
            self.redirect(f"/{query}")
            return

        # Self-hosted ghazal audio sits in repo-root `audio/`, gitignored and
        # kept outside `client/dist/` so builds stay fast. Supports Range so
        # browsers can seek cleanly during local preview.
        if path.startswith(AUDIO_PREFIX):
            rel = path[len(AUDIO_PREFIX):]
            target = self.resolve(AUDIO_ROOT, rel)
            if target is None or not target.is_file():
                self.send_error_page(404, send_body)
                return
            self.serve_audio(target, send_body)
            return

        target = self.resolve(DIST, path)
        if target is None:
            self.send_error_page(404, send_body)
            return
        if target.is_dir():
            if not path.endswith("/"):
                self.redirect(f"{path}/{query}")
                return
            target = target / "index.html"
        if not target.is_file():
            self.send_error_page(404, send_body)
            return

        body = target.read_bytes()
        headers = self.response_headers(target)
        if self.compress and self.accepts_gzip() and self.is_compressible(headers["Content-Type"]):
            body = gzip.compress(body, compresslevel=6)
            headers["Content-Encoding"] = "gzip"
            headers["Vary"] = "Accept-Encoding"

        self.write(200, headers, body, send_body)

    def proxy(self, split, send_body: bool) -> None:
        """Forward one `/api/v1/*` request to the service (R10).

        Path and query go through untouched, the service's status and content
        type come back, and `Cache-Control: no-store` is set here whatever the
        upstream said. A dead or unreachable service is the contract's 503 JSON,
        never HTML and never a stack trace.
        """
        target = f"{self.api_origin}{split.path}"
        if split.query:
            target = f"{target}?{split.query}"

        try:
            request = urllib.request.Request(
                target, method="GET", headers={"Accept": "application/json"}
            )
            with urllib.request.urlopen(request, timeout=API_TIMEOUT) as upstream:
                status = upstream.status
                body = upstream.read()
                ctype = upstream.headers.get("Content-Type") or "application/json; charset=utf-8"
                retry_after = upstream.headers.get("Retry-After")
        except urllib.error.HTTPError as exc:
            # A 404/429/503 the service produced is the service's body, intact.
            status = exc.code
            body = exc.read()
            ctype = exc.headers.get("Content-Type") or "application/json; charset=utf-8"
            retry_after = exc.headers.get("Retry-After")
        except (urllib.error.URLError, TimeoutError, OSError):
            status = 503
            body = json.dumps(
                {
                    "error": {
                        "code": "unavailable",
                        "message": "the draw service is not listening",
                    }
                },
                ensure_ascii=False,
            ).encode("utf-8")
            ctype = "application/json; charset=utf-8"
            retry_after = None

        headers = {"Content-Type": ctype, "Cache-Control": "no-store"}
        if retry_after:
            headers["Retry-After"] = retry_after
        self.write(status, headers, body, send_body)

    def serve_audio(self, target: Path, send_body: bool) -> None:
        """Serve one audio file with `Accept-Ranges: bytes` and 206 support."""
        size = target.stat().st_size
        ctype = content_type(target)
        range_header = self.headers.get("Range")
        headers = {
            "Content-Type": ctype,
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=2592000",
        }
        start, end = 0, size - 1
        status = 200
        if range_header and range_header.startswith("bytes="):
            spec = range_header[6:].split(",", 1)[0].strip()
            parts = spec.split("-", 1)
            if len(parts) == 2:
                try:
                    if parts[0] == "":
                        suffix = int(parts[1])
                        start = max(0, size - suffix)
                    else:
                        start = int(parts[0])
                        end = int(parts[1]) if parts[1] else size - 1
                except ValueError:
                    self.write(416, {"Content-Range": f"bytes */{size}"}, b"", False)
                    return
                if start >= size or end < start:
                    self.write(416, {"Content-Range": f"bytes */{size}"}, b"", False)
                    return
                end = min(end, size - 1)
                status = 206
                headers["Content-Range"] = f"bytes {start}-{end}/{size}"
        length = max(0, end - start + 1)
        if not send_body:
            headers["Content-Length"] = str(length)
            self.send_response(status)
            for key, value in SECURITY_HEADERS.items():
                self.send_header(key, value)
            for key, value in headers.items():
                self.send_header(key, value)
            self.end_headers()
            return
        with target.open("rb") as fh:
            fh.seek(start)
            data = fh.read(length)
        self.write(status, headers, data, send_body=True)

    def resolve(self, base: Path, rel: str) -> Path | None:
        """Join `rel` under `base`, refusing anything that escapes it."""
        try:
            root = base.resolve(strict=True)
        except FileNotFoundError:
            return None
        candidate = (root / rel.lstrip("/")).resolve()
        if candidate != root and root not in candidate.parents:
            return None
        return candidate

    def response_headers(self, target: Path) -> dict[str, str]:
        ctype = content_type(target)
        headers = {"Content-Type": ctype}
        if ctype.startswith("text/html"):
            headers["Cache-Control"] = "no-cache"
        elif self.path.startswith("/_astro/"):
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            headers["Cache-Control"] = "no-cache"
        return headers

    # -- helpers ------------------------------------------------------------

    def accepts_gzip(self) -> bool:
        return "gzip" in (self.headers.get("Accept-Encoding") or "").lower()

    def is_compressible(self, ctype: str) -> bool:
        return any(ctype.startswith(kind) for kind in COMPRESSIBLE)

    def redirect(self, location: str) -> None:
        self.write(
            301,
            {"Location": location, "Content-Type": "text/plain; charset=utf-8"},
            f"301 {location}\n".encode(),
            True,
        )

    def send_error_page(self, status: int, send_body: bool) -> None:
        page = DIST / "404.html"
        if status == 404 and page.is_file():
            body = page.read_bytes()
            ctype = "text/html; charset=utf-8"
        else:
            body = f"{status} {self.responses.get(status, ('error',))[0]}\n".encode()
            ctype = "text/plain; charset=utf-8"
        self.write(
            status,
            {"Content-Type": ctype, "Cache-Control": "no-cache"},
            body,
            send_body,
        )

    def write(self, status: int, headers: dict[str, str], body: bytes, send_body: bool) -> None:
        headers = {key: value for key, value in headers.items() if value}
        headers["Content-Length"] = str(len(body))
        self.send_response(status)
        for key, value in SECURITY_HEADERS.items():
            self.send_header(key, value)
        for key, value in headers.items():
            self.send_header(key, value)
        self.end_headers()
        if send_body:
            self.wfile.write(body)

    def log_message(self, fmt: str, *args: str) -> None:
        sys.stderr.write(f"{self.address_string()} {fmt % args}\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Serve client/dist at /.")
    parser.add_argument("--port", type=int, default=8080, help="port to listen on (default 8080)")
    parser.add_argument("--host", default="127.0.0.1", help="address to bind (default 127.0.0.1)")
    parser.add_argument("--compress", action="store_true", help="gzip text responses, like the live nginx")
    args = parser.parse_args(argv)

    if not (DIST / "index.html").is_file():
        print(f"preview: {DIST.relative_to(ROOT)}/index.html is missing; run `make app-build`", file=sys.stderr)

    PreviewHandler.compress = args.compress
    PreviewHandler.api_origin = (
        os.environ.get("FAAL_API_ORIGIN") or DEFAULT_API_ORIGIN
    ).rstrip("/")
    server = ThreadingHTTPServer((args.host, args.port), PreviewHandler)
    gzip_note = "gzip on" if args.compress else "gzip off"
    print(f"preview: http://{args.host}:{args.port}/  ({gzip_note}, production CSP)", flush=True)
    print(f"preview: /api/v1/* -> {PreviewHandler.api_origin} (no-store, JSON 503 when down)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
