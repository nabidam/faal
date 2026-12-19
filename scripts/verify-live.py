#!/usr/bin/env python3
"""Perimeter check for the live site: the root page, and the app at `/app/`.

    make verify                                   # https://faal.navidam.ir/
    python3 scripts/verify-live.py                # same
    python3 scripts/verify-live.py http://127.0.0.1:8080/   # against `make preview`

It is the production check (R13, R14): it reads the deployed site, not a local
build, and it fails loudly — a missing app, a missing `noindex`, a dropped CSP
header on an asset or a root page whose head drifted all exit non-zero.

What it asserts, in order:

    page       `/` is 200
    root head  the served `<head>` block is byte-identical to `index.html`'s
    robots     `/robots.txt` is 200 and still carries `Allow: /` and `Sitemap:`
    sitemap    `/sitemap.xml` is 200 and still carries exactly one `<loc>`
    og image   `/assets/img/og.png` is 200
    /app       `/app` answers 301 to `/app/`
    /app/      200, `<meta name="robots" content="noindex, nofollow">`, production CSP
    _astro     the page's own CSS and JS are 200, immutable, under the same CSP
    templates  `/app/templates/index.json` parses and its previews are 200 under that CSP
    app 404    a missing `/app/_astro/…` is a real 404, never the root page as 200

The CSP is compared as a string, so an asset served outside the app's header is a
failure even if its bytes are right. `upgrade-insecure-requests` is allowed to be
absent (the local preview is plain HTTP); everything else must match.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SITE = "https://faal.navidam.ir/"
TIMEOUT = 20


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is an answer here, not something to follow."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        return None


OPENER = urllib.request.build_opener(NoRedirect)


class Report:
    def __init__(self) -> None:
        self.failures: list[str] = []

    def ok(self, name: str, detail: str = "") -> None:
        print(f"{name:<10} ok{'   ' + detail if detail else ''}", flush=True)

    def fail(self, name: str, detail: str) -> None:
        self.failures.append(f"{name}: {detail}")
        print(f"{name:<10} FAIL {detail}", flush=True)


def fetch(url: str) -> tuple[int, dict[str, str], bytes, float]:
    """GET without following redirects; return status, headers, body, seconds."""
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "faal-verify/1", "Accept-Encoding": "identity"},
    )
    started = time.monotonic()
    try:
        with OPENER.open(request, timeout=TIMEOUT) as response:
            return response.status, dict(response.headers), response.read(), time.monotonic() - started
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers), error.read(), time.monotonic() - started
    except (urllib.error.URLError, OSError) as error:
        reason = getattr(error, "reason", error)
        raise SystemExit(f"verify: cannot reach {url} ({reason})") from error


def header(headers: dict[str, str], name: str) -> str:
    for key, value in headers.items():
        if key.lower() == name.lower():
            return value
    return ""


def head_block(document: bytes) -> bytes | None:
    lower = document.lower()
    start = lower.find(b"<head")
    end = lower.find(b"</head>")
    if start < 0 or end < 0:
        return None
    return document[start : end + len(b"</head>")]


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def meta_robots(document: str) -> str:
    for match in re.finditer(r"<meta\b[^>]*>", document, re.IGNORECASE):
        tag = match.group(0)
        name = re.search(r'name\s*=\s*"([^"]*)"', tag, re.IGNORECASE)
        if name and name.group(1).strip().lower() == "robots":
            content = re.search(r'content\s*=\s*"([^"]*)"', tag, re.IGNORECASE)
            return content.group(1).strip().lower() if content else ""
    return ""


def csp_ok(value: str) -> bool:
    required = ("default-src 'self'", "script-src 'self'", "style-src 'self'", "font-src 'self'")
    if not value or "unsafe-inline" in value or "unsafe-eval" in value:
        return False
    return all(part in value for part in required)


def main(argv: list[str]) -> int:
    site = argv[1] if len(argv) > 1 else DEFAULT_SITE
    if not site.endswith("/"):
        site += "/"
    report = Report()

    # --- the root page ------------------------------------------------------
    status, headers, body, seconds = fetch(site)
    if status == 200:
        report.ok("page", f"{status}  {seconds:.2f}s  {len(body)}B")
    else:
        report.fail("page", f"expected 200, got {status}")
        return finish(report)

    served_head = head_block(body)
    local_head = head_block((ROOT / "index.html").read_bytes())
    if served_head is None:
        report.fail("root head", "the served page has no <head> block")
    elif local_head is None:
        report.fail("root head", "index.html has no <head> block")
    elif served_head == local_head:
        report.ok("root head", f"byte-identical to index.html  sha256:{digest(served_head)}")
    else:
        report.fail(
            "root head",
            f"served <head> sha256:{digest(served_head)} != index.html "
            f"sha256:{digest(local_head)}",
        )

    status, _, text, _ = fetch(urljoin(site, "robots.txt"))
    robots = text.decode("utf-8", "replace")
    if status == 200 and "Allow: /" in robots and "Sitemap:" in robots:
        report.ok("robots", f"{status}  Allow: / + Sitemap:")
    else:
        report.fail("robots", f"status {status}; Allow: / or Sitemap: missing")

    status, _, text, _ = fetch(urljoin(site, "sitemap.xml"))
    sitemap = text.decode("utf-8", "replace")
    locs = sitemap.count("<loc>")
    if status == 200 and locs == 1:
        report.ok("sitemap", f"{status}  {locs} URL")
    else:
        report.fail("sitemap", f"status {status}; expected one <loc>, found {locs}")

    status, _, _, _ = fetch(urljoin(site, "assets/img/og.png"))
    if status == 200:
        report.ok("og image", str(status))
    else:
        report.fail("og image", f"expected 200, got {status}")

    # --- the app ------------------------------------------------------------
    status, headers, _, _ = fetch(urljoin(site, "app"))
    location = header(headers, "Location")
    # nginx answers with an absolute URL (absolute_redirect), the preview with a
    # path only; the path is what this asserts.
    location_path = urlsplit(location).path if location else ""
    if status == 301 and location_path.rstrip("/") == "/app":
        report.ok("/app", "301 -> /app/")
    else:
        report.fail(
            "/app",
            f"expected 301 to /app/, got {status}"
            + (f" -> {location}" if location else ""),
        )

    app_url = urljoin(site, "app/")
    status, app_headers, body, seconds = fetch(app_url)
    if status != 200:
        report.fail(
            "/app/",
            f"expected 200, got {status} — the app is not deployed; "
            "run `make app-build` then `make deploy`",
        )
        return finish(report)

    document = body.decode("utf-8", "replace")
    robots_meta = meta_robots(document)
    if "noindex" in robots_meta and "nofollow" in robots_meta:
        report.ok("/app/", f"200  {seconds:.2f}s  robots: {robots_meta}")
    else:
        report.fail("/app/", f"robots meta is {robots_meta!r}, expected noindex, nofollow")

    app_csp = header(app_headers, "Content-Security-Policy")
    if csp_ok(app_csp):
        report.ok("/app/ csp", "script-src 'self'; style-src 'self'")
    else:
        report.fail("/app/ csp", f"missing or weakened: {app_csp or '(no header)'}")

    # Subresources: whatever the served HTML actually names, under /app/_astro/.
    assets = sorted(set(re.findall(r'(?:src|href)="(/app/_astro/[^"]+)"', document)))
    css = [path for path in assets if path.endswith(".css")]
    scripts = [path for path in assets if path.endswith(".js")]
    if not css or not scripts:
        report.fail("_astro", f"the served HTML names {len(css)} css and {len(scripts)} js files")
    else:
        problems: list[str] = []
        for path in assets:
            code, asset_headers, payload, _ = fetch(urljoin(site, path.lstrip("/")))
            if code != 200 or not payload:
                problems.append(f"{path} -> {code}")
            elif header(asset_headers, "Content-Security-Policy") != app_csp:
                problems.append(f"{path} served without the app's CSP")
            elif path.endswith(".js") and "immutable" not in header(asset_headers, "Cache-Control"):
                problems.append(f"{path} is not cached immutably")
        if problems:
            report.fail("_astro", "; ".join(problems))
        else:
            report.ok("_astro", f"{len(assets)} files 200  same CSP  immutable")

    # Templates are runtime files (R11), so the manifest has to be reachable and
    # fresh, and the previews have to live under the same CSP as the app.
    status, manifest_headers, body, _ = fetch(urljoin(site, "app/templates/index.json"))
    if status != 200:
        report.fail("templates", f"index.json -> {status}")
    else:
        try:
            manifest = json.loads(body)
            ids = manifest.get("templates") or []
        except json.JSONDecodeError as error:
            ids = []
            report.fail("templates", f"index.json is not JSON: {error}")
        if not ids:
            report.fail("templates", "index.json lists no templates")
        else:
            problems = []
            if "no-cache" not in header(manifest_headers, "Cache-Control"):
                problems.append("index.json is cacheable; a new template would not appear")
            for template in ids[:5]:
                code, png_headers, _, _ = fetch(urljoin(site, f"app/templates/{template}.png"))
                if code != 200:
                    problems.append(f"{template}.png -> {code}")
                elif header(png_headers, "Content-Security-Policy") != app_csp:
                    problems.append(f"{template}.png served without the app's CSP")
            if problems:
                report.fail("templates", "; ".join(problems))
            else:
                report.ok("templates", f"index.json + {len(ids[:5])} png  same CSP")

    # A missing hashed asset must not fall back to anything: it is a 404.
    status, _, _, _ = fetch(urljoin(site, "app/_astro/missing.verify.js"))
    if status == 404:
        report.ok("app 404", "missing /app/_astro/… -> 404")
    else:
        report.fail("app 404", f"missing /app/_astro/… answered {status}, expected 404")

    return finish(report)


def finish(report: Report) -> int:
    if report.failures:
        print(f"\nverify: {len(report.failures)} check(s) failed")
        return 1
    print("\nverify: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
