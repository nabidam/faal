#!/usr/bin/env python3
"""Serve the review app: one ghazal and its فال at a time, writing each decision as it is made.

This is a local tool, not the site. It serves `review/` as a plain
HTML/CSS/JS app, listens on the LAN so a phone can do the review, and offers the two things a
static page cannot: the page image of the scan and a write endpoint.

It never touches `data/faal.json`. Every action appends to `data/review-decisions.json`, and
`scripts/faal-edit.py` folds that into the published set — so the review log is the record of
what was decided, and the data stays generated.

Routes
  GET  /                     the app
  GET  /api/session          every record, with its ghazal, flags and saved decision
  GET  /api/page/<order>     the page image: the فال block at 2× the scan (check a word)
  POST /api/decide           {"order", "verdict": approve|edit|skip, "text"?}

Usage:
  python3 scripts/faal-review-server.py            # http://127.0.0.1:8765, and the LAN
  python3 scripts/faal-review-server.py --no-lan   # localhost only
  python3 scripts/faal-review-server.py --port 9000 --open
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import pathlib
import subprocess
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
REVIEW = ROOT / "review"
FONTS = ROOT / "assets" / "fonts"
QAZ = pathlib.Path("/tmp/opencode/qaz.xml")
FAAL = ROOT / "data" / "faal.json"
DRAFT = ROOT / "data" / "faal-draft.json"
DECISIONS = ROOT / "data" / "review-decisions.json"
LAYOUT = ROOT / "data" / "import" / "scan-layout.json"

LOCK = threading.Lock()

spec = importlib.util.spec_from_file_location("fv", ROOT / "scripts" / "faal-vision.py")
fv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fv)

spec = importlib.util.spec_from_file_location("fc", ROOT / "scripts" / "faal-conflicts.py")
fc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fc)

spec = importlib.util.spec_from_file_location("fe", ROOT / "scripts" / "faal-edit.py")
fe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fe)

OCR: dict[int, str] = {}
OCR_STAMP = 0.0

TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
         ".woff2": "font/woff2", ".json": "application/json; charset=utf-8",
         ".png": "image/png"}


def load(path: pathlib.Path, default):
    if not path.is_file():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def save_decisions(data: dict[int, dict]) -> None:
    payload = {str(k): v for k, v in sorted(data.items())}
    tmp = DECISIONS.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.replace(DECISIONS)


def fold() -> tuple[bool, str]:
    """Write the decisions into data/faal.json through the one editorial layer.

    The console can make a decision without publishing it, but leaving the two files out of
    step is exactly the drift this repo keeps trying to avoid — so every decision is folded
    immediately, and the caller reports it if the layer refuses.
    """
    run = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "faal-edit.py")],
        capture_output=True,
        text=True,
        cwd=ROOT,
    )
    if run.returncode != 0:
        detail = (run.stderr or run.stdout or "").strip()
        return False, detail.splitlines()[-1] if detail else "faal-edit failed"
    return True, ""


def ocr_blocks() -> dict[int, str]:
    """The OCR text of every cut فال block, reloaded when the layout file changes."""
    global OCR, OCR_STAMP
    try:
        stamp = LAYOUT.stat().st_mtime
    except OSError:
        return {}
    if stamp != OCR_STAMP:
        OCR = {r["page"]: r.get("fal") or "" for r in load(LAYOUT, [])}
        OCR_STAMP = stamp
    return OCR


def session() -> dict:
    faal = load(FAAL, [])
    decisions = {int(k): v for k, v in load(DECISIONS, {}).items()}
    drafts = {e["order"]: fe.tidy(e["text"]) for e in load(DRAFT, [])}
    ocr = ocr_blocks()
    records = []
    for e in faal:
        n = e["order"]
        d = decisions.get(n)
        sites = fc.conflicts(e["text"], ocr.get(e.get("page"), "")) if ocr.get(e.get("page")) else []
        records.append(
            {
                "order": n,
                "page": e.get("page"),
                "editedPage": (e.get("page") or 0) + 1,
                "text": e["text"],
                "draftText": drafts.get(n, e["text"]),
                "reviewed": e.get("reviewed"),
                "legacyReviewed": bool(e.get("reviewed")),
                "read": e.get("read"),
                "doubt": bool(e.get("doubt")),
                "complete": bool(e.get("complete", True)),
                "gap": "[نامعلوم]" in e["text"],
                "conflicts": sites,
                "verdict": d.get("verdict") if d else None,
                "saved": d.get("text") if d else None,
                "decidedAt": d.get("at") if d else None,
            }
        )
    counts = {
        "total": len(records),
        "approved": sum(1 for r in records if r["verdict"] == "approve"),
        "edited": sum(1 for r in records if r["verdict"] == "edit"),
        "skipped": sum(1 for r in records if r["verdict"] == "skip"),
        "planned": len(records) - sum(1 for r in records if r["verdict"] in ("approve", "edit")),
    }
    return {"records": records, "counts": counts}


def page_png(order: int) -> bytes | None:
    from PIL import Image

    cached = fv.ident.CACHE / f"review_{order:04d}.png"
    if cached.is_file():
        return cached.read_bytes()

    faal = {e["order"]: e for e in load(FAAL, [])}
    record = faal.get(order)
    if not record or not record.get("page"):
        return None
    page = int(record["page"])
    png = fv.ident.page_image(page)
    # Leaves recovered at a fixed crop have no usable «تعبیر غزل» anchor: the geometry
    # sometimes finds a short block and hides most of the paragraph (order 163 lost four
    # lines this way). Show those at the same fixed box the recovery read.
    if (record.get("read") or "").startswith("vision-offset"):
        box = (60, 560, 557, 915)
    else:
        box = fv.block_box(fv.objs[page], fv.WIDTH) if hasattr(fv, "objs") else None
        if box is None:
            box = (60, 560, 557, 915)
    # The geometric box starts at the «تعبیر غزل» anchor, which clips its ascenders. A
    # reviewer checking a word wants the heading in the picture, so back off a little.
    # The crop's own bottom reaches past the last band to catch a line the OCR missed; on
    # screen that also catches the top of the folio, so stop above it.
    box = (box[0], max(box[1] - 55, 0), box[2], min(box[3], 918))
    with Image.open(png) as im:
        cut = im.crop((box[0] * 4, box[1] * 4, box[2] * 4, box[3] * 4))
        width = min(1100, cut.width)
        cut = cut.resize((width, round(cut.height * width / cut.width)), Image.LANCZOS)
        cut.save(cached)
    return cached.read_bytes()


class Handler(BaseHTTPRequestHandler):
    server_version = "faal-review/1"

    def log_message(self, fmt: str, *args) -> None:  # quieter than the default
        print("  " + fmt % args, flush=True)

    def send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, code: int, payload) -> None:
        self.send(code, json.dumps(payload, ensure_ascii=False).encode(), TYPES[".json"])

    def do_GET(self) -> None:  # noqa: N802
        url = urllib.parse.urlparse(self.path)
        path = url.path
        if path.rstrip("/") in ("/api/session", "/api/session.json"):
            return self.send_json(200, session())
        if path.startswith("/api/page/"):
            try:
                order = int(path.rsplit("/", 1)[-1])
            except ValueError:
                return self.send_json(400, {"error": "bad order"})
            try:
                body = page_png(order)
            except Exception as exc:  # pragma: no cover - network / pillow
                return self.send_json(503, {"error": str(exc)})
            if body is None:
                return self.send_json(404, {"error": "no page for that order"})
            return self.send(200, body, TYPES[".png"])
        if path.startswith("/api/"):
            return self.send_json(404, {"error": "no such route"})

        if path.startswith("/fonts/"):
            name = pathlib.Path(path).name
            font = FONTS / name
            if not name.endswith(".woff2") or not font.is_file():
                return self.send_json(404, {"error": "no such font"})
            return self.send(200, font.read_bytes(), TYPES[".woff2"], {"Cache-Control": "max-age=86400"})

        target = REVIEW / (path.lstrip("/") or "index.html")
        if not target.is_file():
            target = REVIEW / "index.html"
        if not target.resolve().is_relative_to(REVIEW.resolve()):
            return self.send_json(403, {"error": "outside review/"})
        return self.send(200, target.read_bytes(), TYPES.get(target.suffix, "application/octet-stream"))

    def do_POST(self) -> None:  # noqa: N802
        if not urllib.parse.urlparse(self.path).path.startswith("/api/decide"):
            return self.send_json(404, {"error": "no such route"})
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1_000_000:
            return self.send_json(413, {"error": "too large"})
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            order = int(body["order"])
            verdict = body.get("verdict")
        except Exception:
            return self.send_json(400, {"error": "expected {order, verdict}"})
        if verdict not in ("approve", "edit", "skip", "clear"):
            return self.send_json(400, {"error": "verdict must be approve|edit|skip|clear"})
        text = (body.get("text") or "").strip()
        if verdict == "edit" and len(text) < 20:
            return self.send_json(400, {"error": "edited text is too short to be a فال"})

        with LOCK:
            decisions = {int(k): v for k, v in load(DECISIONS, {}).items()}
            if verdict == "clear":
                decisions.pop(order, None)
            else:
                decisions[order] = {
                    "verdict": verdict,
                    "text": text if verdict == "edit" else None,
                    "at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
                }
            save_decisions(decisions)
            folded, why = fold()
            counts = session()["counts"]
            counts["folded"] = folded
            if not folded:
                counts["warning"] = why
            return self.send_json(200, counts)


def lan_ips() -> list[str]:
    """The addresses a phone on the same network can reach, without the docker bridges."""
    import socket

    ips: list[str] = []
    try:
        out = subprocess.run(
            ["ip", "-4", "-o", "addr", "show", "scope", "global"],
            capture_output=True,
            text=True,
            timeout=3,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        out = ""
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 4 or parts[2] != "inet":
            continue
        name = parts[1]
        if name.startswith(("docker", "br-", "veth", "virbr", "lo")):
            continue
        ip = parts[3].split("/")[0]
        if ip not in ips:
            ips.append(ip)
    if ips:
        return ips

    found: set[str] = set()
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(("192.168.0.1", 9))  # no packet sent: this only picks a route
        found.add(probe.getsockname()[0])
        probe.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in found if not ip.startswith("127."))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument(
        "--lan",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="listen on every interface so a phone on the same network can review (--no-lan: localhost only)",
    )
    ap.add_argument("--open", action="store_true")
    args = ap.parse_args()

    if not QAZ.is_file():
        print(f"missing {QAZ} — run `make fal-layout` once to fetch it", flush=True)
        return 1
    fv.objs = list(fv.ET.parse(QAZ).getroot().iter("OBJECT"))
    fv.WIDTH = int(fv.objs[0].get("width", 602))

    host = "0.0.0.0" if args.lan else args.host
    httpd = ThreadingHTTPServer((host, args.port), Handler)
    data = session()
    print(f"review app on http://127.0.0.1:{args.port}/ — {data['counts']['planned']} to review", flush=True)
    if args.lan:
        for ip in lan_ips():
            print(f"  phone, same network: http://{ip}:{args.port}/", flush=True)
    if args.open:
        import webbrowser

        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
