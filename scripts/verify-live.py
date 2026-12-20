#!/usr/bin/env python3
"""Perimeter check for the live site: the app at `/`, its files, and the api.

    make verify                                   # https://faal.navidam.ir/
    python3 scripts/verify-live.py                # same
    python3 scripts/verify-live.py http://127.0.0.1:8080/   # against `make preview`

It is the production check (R13, R14): it reads the deployed site, not a local
build, and it fails loudly — a missing page, a lost `index, follow`, a dropped
CSP header on an asset, a broken canonical URL or a dead draw door all exit
non-zero.

What it asserts, in order:

    page       `/` is 200
    robots meta `index, follow` (the app is the product and meant to rank)
    canonical  absolute `https://faal.navidam.ir/`
    head       a non-empty title and meta description
    h1         exactly one in the server-rendered HTML
    json-ld    the application/ld+json block parses and carries an fa-IR node
    csp        the production policy on the page
    robots     `/robots.txt` is 200 and carries `Allow: /` and `Sitemap:`
    sitemap    `/sitemap.xml` is 200 and carries exactly the two indexable URLs
    about      `/درباره/` is 200, `index, follow`, canonical, one <h1>, same CSP
    og image   `/assets/img/og.png` is 200
    _astro     the page's own CSS and JS are 200, immutable, under the same CSP
    templates  `/templates/index.json` parses and its previews are 200 under that CSP
    404        a missing `/_astro/…` is a real 404, never the page as 200
    /app/      the old app URL answers 301 to `/`
    api wall   `/server/…` and `/uv.lock` are 403; unknown `/api/` is JSON 404
    api health `/api/v1/health` is 200, JSON `{status, schema, corpus, published}`, no-store
    api draw   `/api/v1/draw` is 200, the frozen contract shape, no-store
    api exclude one `?exclude=<drawn>` draw answers 200 and a different number
    api trip   25 rapid draws: 20 x 200 then 429 + `Retry-After`; one after 2 s is 200

The trip is bounded at 26 requests in total (25 in the burst, one 2 s later) and
needs the per-IP limiter, so it only runs against the production host unless
`FAAL_VERIFY_TRIP=1` is set; on a local preview it prints `skip`. A failure in
the api block ends the run immediately: a broken draw door is not something to
report after three more checks.

The CSP is compared as a string, so an asset served outside the app's header is a
failure even if its bytes are right. `upgrade-insecure-requests` is allowed to be
absent (the local preview is plain HTTP); everything else must match.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import quote, unquote, urljoin, urlsplit

DEFAULT_SITE = "https://faal.navidam.ir/"
PRODUCTION_HOST = "faal.navidam.ir"
ABOUT_URL = "https://faal.navidam.ir/%D8%AF%D8%B1%D8%A8%D8%A7%D8%B1%D9%87/"
TIMEOUT = 20

# The rate-limit trip (R5): 25 draws in one burst, then one 2 s later — 26
# requests in total, never more. The per-IP nginx zone is `rate=60r/m` with
# `burst=20 nodelay`; the burst below keeps at most 10 connections in flight
# because the same location also has `limit_conn 10`, and a 503 from the
# connection limit would not be the rate limiter's answer.
BURST = 25
BURST_WORKERS = 10
RECOVERY_SLEEP = 2.0

# The two provenances a فال may carry (server/corpus.py, SOURCES).
SOURCES = ("recovered", "authored")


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

    def skip(self, name: str, detail: str) -> None:
        print(f"{name:<10} skip {detail}", flush=True)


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


def is_iso_date(value: object) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        return False
    return True


def json_payload(body: bytes) -> tuple[object | None, str]:
    """The body as JSON, or `None` and the reason it is not."""
    try:
        return json.loads(body), ""
    except json.JSONDecodeError as error:
        return None, f"body is not JSON: {error}"


def draw_problems(payload: object) -> list[str]:
    """Every way the frozen draw shape can be wrong (001-client PLAN §4)."""
    if not isinstance(payload, dict):
        return ["the draw body is not an object"]
    problems: list[str] = []
    if payload.get("schema") != 1:
        problems.append(f"schema is {payload.get('schema')!r}, expected 1")
    if not is_iso_date(payload.get("corpus")):
        problems.append(f"corpus is {payload.get('corpus')!r}, expected an ISO date")
    ghazal = payload.get("ghazal")
    if not isinstance(ghazal, dict):
        problems.append("no ghazal object")
        return problems
    number = ghazal.get("number")
    if not isinstance(number, int) or isinstance(number, bool) or number < 1:
        problems.append(f"ghazal.number is {number!r}, expected a positive integer")
    couplets = ghazal.get("couplets")
    if not isinstance(couplets, list) or not couplets:
        problems.append("couplets is empty; the draw always carries the whole ghazal")
    else:
        for order, couplet in enumerate(couplets, start=1):
            if not isinstance(couplet, dict):
                problems.append(f"couplet {order} is not an object")
                continue
            for side in ("first", "second"):
                text = couplet.get(side)
                if not isinstance(text, str) or not text.strip():
                    problems.append(f"couplet {order} has no {side} hemistich")
    faal = payload.get("faal")
    if not isinstance(faal, dict):
        problems.append("no faal object")
        return problems
    text = faal.get("text")
    if not isinstance(text, str) or not text.strip():
        problems.append("faal.text is empty")
    if not is_iso_date(faal.get("reviewed")):
        problems.append(f"faal.reviewed is {faal.get('reviewed')!r}, expected an ISO date")
    if faal.get("source") not in SOURCES:
        problems.append(f"faal.source is {faal.get('source')!r}, expected recovered|authored")
    return problems


def numeric_retry_after(value: str) -> int | None:
    """`Retry-After` as delay-seconds, or `None` when it is not a number ≥ 1."""
    value = value.strip()
    if not value.isdigit():
        return None
    seconds = int(value)
    return seconds if seconds >= 1 else None


def trip_wanted(site: str) -> bool:
    """The limiter trip needs the production per-IP zone (or an explicit yes)."""
    if os.environ.get("FAAL_VERIFY_TRIP") == "1":
        return True
    return urlsplit(site).hostname == PRODUCTION_HOST


def main(argv: list[str]) -> int:
    site = argv[1] if len(argv) > 1 else DEFAULT_SITE
    if not site.endswith("/"):
        site += "/"
    report = Report()

    # --- the page -----------------------------------------------------------
    status, page_headers, body, seconds = fetch(site)
    if status == 200:
        report.ok("page", f"{status}  {seconds:.2f}s  {len(body)}B")
    else:
        report.fail("page", f"expected 200, got {status}")
        return finish(report)

    document = body.decode("utf-8", "replace")

    # The page is the product now: it must be crawlable and self-identifying.
    robots_meta = meta_robots(document)
    if "index" in robots_meta and "noindex" not in robots_meta:
        report.ok("robots meta", robots_meta)
    else:
        report.fail("robots meta", f"is {robots_meta!r}, expected index, follow")

    canonical = re.search(
        r'<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"', document, re.IGNORECASE
    )
    if canonical and canonical.group(1).rstrip("/") == "https://faal.navidam.ir":
        report.ok("canonical", canonical.group(1))
    else:
        report.fail(
            "canonical",
            f"is {canonical.group(1) if canonical else '(missing)'!r}, expected the absolute root URL",
        )

    title = re.search(r"<title>(.*?)</title>", document, re.IGNORECASE | re.DOTALL)
    description = re.search(
        r'<meta\b[^>]*name="description"[^>]*content="([^"]*)"', document, re.IGNORECASE
    )
    if title and title.group(1).strip() and description and description.group(1).strip():
        report.ok("head", "title + description")
    else:
        report.fail("head", "title or meta description is missing")

    if len(re.findall(r"<h1\b", document, re.IGNORECASE)) == 1:
        report.ok("h1", "exactly one")
    else:
        report.fail("h1", "the served HTML does not carry exactly one <h1>")

    schema = re.search(
        r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>',
        document,
        re.IGNORECASE | re.DOTALL,
    )
    if not schema:
        report.fail("json-ld", "no application/ld+json block")
    else:
        try:
            data = json.loads(schema.group(1))
        except json.JSONDecodeError as error:
            report.fail("json-ld", f"block is not JSON: {error}")
        else:
            graph = data.get("@graph") if isinstance(data, dict) else None
            if isinstance(graph, list) and any(
                isinstance(node, dict) and node.get("inLanguage") == "fa-IR" for node in graph
            ):
                report.ok("json-ld", f"valid, {len(graph)} nodes, fa-IR")
            else:
                report.fail("json-ld", "the @graph is missing or carries no fa-IR node")

    page_csp = header(page_headers, "Content-Security-Policy")
    if csp_ok(page_csp):
        report.ok("csp", "script-src 'self'; style-src 'self'")
    else:
        report.fail("csp", f"missing or weakened: {page_csp or '(no header)'}")

    status, _, text, _ = fetch(urljoin(site, "robots.txt"))
    robots = text.decode("utf-8", "replace")
    if status == 200 and "Allow: /" in robots and "Sitemap:" in robots:
        report.ok("robots", f"{status}  Allow: / + Sitemap:")
    else:
        report.fail("robots", f"status {status}; Allow: / or Sitemap: missing")

    status, _, text, _ = fetch(urljoin(site, "sitemap.xml"))
    sitemap = text.decode("utf-8", "replace")
    locs = re.findall(r"<loc>([^<]+)</loc>", sitemap)
    expected_locs = ["https://faal.navidam.ir/", ABOUT_URL]
    if status == 200 and locs == expected_locs:
        report.ok("sitemap", f"{status}  {len(locs)} URLs")
    else:
        report.fail("sitemap", f"status {status}; expected {expected_locs}, found {locs}")

    # The explainer is the only second URL: indexable, self-canonical, one h1,
    # and served under the same CSP as the page it explains.
    status, about_headers, about_body, _ = fetch(site + quote("درباره/"))
    about = about_body.decode("utf-8", "replace")
    about_canonical = re.search(
        r'<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"', about, re.IGNORECASE
    )
    about_robots = meta_robots(about)
    if (
        status == 200
        and "index" in about_robots
        and "noindex" not in about_robots
        and about_canonical
        and unquote(about_canonical.group(1)) == unquote(ABOUT_URL)
        and len(re.findall(r"<h1\b", about, re.IGNORECASE)) == 1
        and header(about_headers, "Content-Security-Policy") == page_csp
    ):
        report.ok("about", f"{status}  index, follow  canonical  one h1  same CSP")
    else:
        report.fail(
            "about",
            f"status {status}; robots {about_robots!r}; "
            f"canonical {about_canonical.group(1) if about_canonical else '(missing)'!r}",
        )

    status, _, _, _ = fetch(urljoin(site, "assets/img/og.png"))
    if status == 200:
        report.ok("og image", str(status))
    else:
        report.fail("og image", f"expected 200, got {status}")

    # --- the app's files ----------------------------------------------------
    # Subresources: whatever the served HTML actually names, under /_astro/.
    assets = sorted(set(re.findall(r'(?:src|href)="(/_astro/[^"]+)"', document)))
    css = [path for path in assets if path.endswith(".css")]
    scripts = [path for path in assets if path.endswith(".js")]
    if not css or not scripts:
        report.fail("_astro", f"the served HTML names {len(css)} css and {len(scripts)} js files")
    else:
        problems = []
        for path in assets:
            code, asset_headers, payload, _ = fetch(urljoin(site, path.lstrip("/")))
            if code != 200 or not payload:
                problems.append(f"{path} -> {code}")
            elif header(asset_headers, "Content-Security-Policy") != page_csp:
                problems.append(f"{path} served without the page's CSP")
            elif path.endswith(".js") and "immutable" not in header(asset_headers, "Cache-Control"):
                problems.append(f"{path} is not cached immutably")
        if problems:
            report.fail("_astro", "; ".join(problems))
        else:
            report.ok("_astro", f"{len(assets)} files 200  same CSP  immutable")

    # Templates are runtime files (R11), so the manifest has to be reachable and
    # fresh, and the previews have to live under the same CSP as the page.
    status, manifest_headers, body, _ = fetch(urljoin(site, "templates/index.json"))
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
                # Each id has a `-thumb.jpg` preview and a `-bg.jpg` ground. The
                # preview is the one a reader sees before the card is chosen.
                code, preview_headers, _, _ = fetch(
                    urljoin(site, f"templates/{template}-thumb.jpg")
                )
                if code != 200:
                    problems.append(f"{template}-thumb.jpg -> {code}")
                elif header(preview_headers, "Content-Security-Policy") != page_csp:
                    problems.append(f"{template}-thumb.jpg served without the page's CSP")
            if problems:
                report.fail("templates", "; ".join(problems))
            else:
                report.ok("templates", f"index.json + {len(ids[:5])} previews  same CSP")

    # A missing hashed asset must not fall back to anything: it is a 404.
    status, _, _, _ = fetch(urljoin(site, "_astro/missing.verify.js"))
    if status == 404:
        report.ok("404", "missing /_astro/… -> 404")
    else:
        report.fail("404", f"missing /_astro/… answered {status}, expected 404")

    # The app used to live at /app/; old links must land on the root.
    status, headers, _, _ = fetch(urljoin(site, "app/"))
    location = header(headers, "Location")
    location_path = urlsplit(location).path if location else ""
    if status == 301 and location_path.rstrip("/") == "":
        report.ok("/app/", "301 -> /")
    else:
        report.fail("/app/", f"expected 301 to /, got {status}" + (f" -> {location}" if location else ""))

    # --- the api wall -------------------------------------------------------
    # The api trees sit at the web root after a deploy and must never be served,
    # and every path under /api/ that the contract does not define answers the
    # contract's JSON 404, not the root page's HTML.
    wall = []
    for path in ("server/corpus.json", ".venv/pyvenv.cfg", "uv.lock", "pyproject.toml"):
        status, _, _, _ = fetch(urljoin(site, path.lstrip("/")))
        if status != 403:
            wall.append(f"/{path} answered {status}, expected 403")
        else:
            report.ok(f"api wall /{path}", "403")
    for path in ("api", "api/v9/draw"):
        status, wall_headers, wall_body, _ = fetch(urljoin(site, path))
        if status != 404:
            wall.append(f"/{path} answered {status}, expected 404")
            continue
        payload, why = json_payload(wall_body)
        code = payload.get("error", {}).get("code") if isinstance(payload, dict) else None
        if why or code != "unavailable":
            wall.append(f"/{path} body is {why or code!r}, expected unavailable")
        elif "no-store" not in header(wall_headers, "Cache-Control").lower():
            wall.append(f"/{path} is not no-store")
        else:
            report.ok(f"api wall /{path}", "404 unavailable  no-store")
    if wall:
        report.fail("api wall", "; ".join(wall))
        return finish(report)

    # --- the api ------------------------------------------------------------
    # The existing checks first, then the draw door (PLAN §7). Each api check
    # ends the run on failure: a broken draw door is not something to report
    # after three more checks.

    status, api_headers, body, seconds = fetch(urljoin(site, "api/v1/health"))
    problems = []
    if status != 200:
        problems.append(f"expected 200, got {status}")
    if "json" not in header(api_headers, "Content-Type").lower():
        problems.append(f"content-type is {header(api_headers, 'Content-Type')!r}")
    if "no-store" not in header(api_headers, "Cache-Control").lower():
        problems.append("Cache-Control is not no-store")
    payload, why = json_payload(body)
    if why:
        problems.append(why)
    elif not isinstance(payload, dict):
        problems.append("the health body is not an object")
    else:
        if payload.get("status") != "ok":
            problems.append(f"status is {payload.get('status')!r}, expected ok")
        if payload.get("schema") != 1:
            problems.append(f"schema is {payload.get('schema')!r}, expected 1")
        if not is_iso_date(payload.get("corpus")):
            problems.append(f"corpus is {payload.get('corpus')!r}, expected an ISO date")
        published = payload.get("published")
        if not isinstance(published, int) or isinstance(published, bool) or published < 1:
            problems.append(f"published is {published!r}, expected a positive integer")
    if problems:
        report.fail("api health", "; ".join(problems))
        return finish(report)
    report.ok(
        "api health",
        f"{status}  {seconds:.2f}s  ok  schema 1  corpus {payload['corpus']}"
        f"  {payload['published']} published  no-store",
    )

    draw_url = urljoin(site, "api/v1/draw")
    status, draw_headers, body, seconds = fetch(draw_url)
    problems = []
    if status != 200:
        problems.append(f"expected 200, got {status}")
    if "json" not in header(draw_headers, "Content-Type").lower():
        problems.append(f"content-type is {header(draw_headers, 'Content-Type')!r}")
    if "no-store" not in header(draw_headers, "Cache-Control").lower():
        problems.append("Cache-Control is not no-store")
    payload, why = json_payload(body)
    if why:
        problems.append(why)
    else:
        problems.extend(draw_problems(payload))
    if problems:
        report.fail("api draw", "; ".join(problems))
        return finish(report)
    draw = payload
    number = draw["ghazal"]["number"]
    report.ok(
        "api draw",
        f"{status}  {seconds:.2f}s  ghazal {number}  "
        f"{len(draw['ghazal']['couplets'])} couplets  no-store",
    )

    status, _, body, seconds = fetch(f"{draw_url}?exclude={number}")
    problems = []
    if status != 200:
        problems.append(f"expected 200, got {status}")
    payload, why = json_payload(body)
    if why:
        problems.append(why)
    else:
        problems.extend(draw_problems(payload))
        if not problems and payload["ghazal"]["number"] == number:
            problems.append(f"exclude {number} still drew {number}")
    if problems:
        report.fail("api exclude", "; ".join(problems))
        return finish(report)
    report.ok("api exclude", f"exclude {number} -> {payload['ghazal']['number']}  {seconds:.2f}s")

    if not trip_wanted(site):
        report.skip(
            "api trip",
            "needs the production per-IP limiter (FAAL_VERIFY_TRIP=1 to force)",
        )
        return finish(report)

    # The three probes above spent three of the zone's 20 burst tokens, and the
    # zone refills one per second: wait for a full bucket so the burst below
    # measures the limiter and not the verifier's own probes. This is a wait,
    # not a request — the trip stays exactly 26 requests.
    time.sleep(3.2)
    with concurrent.futures.ThreadPoolExecutor(max_workers=BURST_WORKERS) as pool:
        burst = list(pool.map(lambda _: fetch(draw_url), range(BURST)))

    codes = [item[0] for item in burst]
    passes = codes.count(200)
    limited = [item for item in burst if item[0] == 429]
    unexpected = [item for item in burst if item[0] not in (200, 429)]
    if unexpected:
        code, _, payload, _ = unexpected[0]
        report.fail(
            "api trip",
            f"{len(unexpected)} of {BURST} burst requests answered {code}, not 200/429: "
            f"{payload[:120]!r}",
        )
        return finish(report)
    if passes < 20:
        report.fail(
            "api trip",
            f"only {passes} of {BURST} rapid draws passed; the burst zone allows 20",
        )
        return finish(report)
    if not limited:
        report.fail(
            "api trip",
            f"all {BURST} rapid draws answered 200; the per-IP limiter did not engage",
        )
        return finish(report)

    _, limited_headers, limited_body, _ = limited[0]
    retry_after = numeric_retry_after(header(limited_headers, "Retry-After"))
    limited_payload, _ = json_payload(limited_body)
    limited_code = ""
    if isinstance(limited_payload, dict) and isinstance(limited_payload.get("error"), dict):
        limited_code = str(limited_payload["error"].get("code") or "")
    if retry_after is None:
        report.fail(
            "api trip",
            f"429 without a numeric Retry-After >= 1: "
            f"{header(limited_headers, 'Retry-After')!r}",
        )
        return finish(report)
    if limited_code != "rate_limited":
        report.fail("api trip", f"429 body code is {limited_code!r}, expected rate_limited")
        return finish(report)

    time.sleep(RECOVERY_SLEEP)
    status, _, body, seconds = fetch(draw_url)
    if status != 200:
        report.fail(
            "api trip",
            f"the draw {RECOVERY_SLEEP:.0f} s after the burst answered {status}, expected 200",
        )
        return finish(report)
    report.ok(
        "api trip",
        f"26 requests: {passes} x 200, {len(limited)} x 429 (Retry-After {retry_after}), "
        f"then 200  {seconds:.2f}s",
    )

    return finish(report)


def finish(report: Report) -> int:
    if report.failures:
        print(f"\nverify: {len(report.failures)} check(s) failed")
        return 1
    print("\nverify: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
