"""R6's pre-deploy evidence: the shipped nginx vhost carries the limits.

The dev machine has no nginx binary and this cycle may not install one, so the
host cannot parse or load the vhost: `nginx -t`, `nginx -T` and a live 429 trip
are U5's production checks. (A throwaway `nginx:1.24-alpine` container with the
file mounted at sites-enabled and stub certificates is a local way to run
`nginx -t` without installing anything; that parse passed on 2026-12-20, and its
429/503 responses carried the bodies asserted below.) What this suite holds on
every run is the file itself — it reads `deploy/nginx/faal.navidam.ir.conf` as
text and asserts, block by block, every directive R6 and R8 require:

- the four zones (`api_ip`, `api_global`, `api_conn_ip`, `api_conn_all`) are
  http-level, at the top of the file, because sites-enabled files are included
  from inside `http`;
- `location /api/v1/` proxies to loopback, takes GET only, carries both
  `limit_req`s with their bursts, both `limit_conn`s, `limit_req_status 429`,
  `expires off` + `Cache-Control: no-store`, and includes the security-header
  snippet — a location-level `add_header` would otherwise cancel the
  server-level header set, so the include is the only correct form;
- `proxy_intercept_errors` is off, and the `429`/`503` bodies nginx generates
  itself are the contract's JSON with `Retry-After: 2`;
- the non-API `404` page is untouched.

Assertions are scoped to a brace-matched block, never to the whole file, so a
directive moved into another location cannot pass for this one.
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "deploy" / "nginx" / "faal.navidam.ir.conf"
SNIPPET = ROOT / "deploy" / "nginx" / "snippets" / "faal.navidam.ir.headers.conf"
INSTALL = ROOT / "scripts" / "install-nginx.sh"

API_LOCATION = "location /api/v1/"
RATE_LIMITED = "location @api_rate_limited"
UNAVAILABLE = "location @api_unavailable"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def block(config: str, selector: str) -> str:
    """The body of `selector { … }`, braces matched, comments/strings skipped."""
    at = config.index(selector)
    open_at = config.index("{", at)
    depth = 0
    index = open_at
    while index < len(config):
        char = config[index]
        if char == "#":
            newline = config.find("\n", index)
            if newline == -1:
                break
            index = newline
        elif char in "\"'":
            close = config.find(char, index + 1)
            if close == -1:
                break
            index = close
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return config[open_at + 1 : index]
        index += 1
    raise AssertionError(f"{selector!r} has no closing brace in {CONFIG}")


def http_level(config: str) -> str:
    """Everything outside any `server { … }`: where zones must live."""
    return re.split(r"^server \{", config, maxsplit=1, flags=re.MULTILINE)[0]


def quoted_body(body: str) -> dict:
    """The `return <code> '<json>'` payload of an error location."""
    match = re.search(r"return \d+ '(\{.*\})';", body, re.DOTALL)
    if match is None:
        raise AssertionError("no `return <code> '<json>'` in this block")
    return json.loads(match.group(1))


class ConfigTextTest(unittest.TestCase):
    """The two files exist and the one that ships is the one asserted below."""

    def test_the_vhost_and_its_snippet_are_shipped(self) -> None:
        self.assertTrue(CONFIG.is_file(), CONFIG)
        self.assertTrue(SNIPPET.is_file(), SNIPPET)

    def test_the_install_script_ships_the_snippet_the_vhost_includes(self) -> None:
        install = text(INSTALL)
        self.assertIn(SNIPPET.name, install)
        self.assertIn("sites-available/$SITE", install)
        self.assertIn("nginx -t", install, "nothing reloads unless the config parses")

    def test_the_snippet_holds_the_security_headers_and_the_vhost_does_not(self) -> None:
        snippet = text(SNIPPET)
        config = text(CONFIG)
        for header in (
            "Strict-Transport-Security",
            "X-Content-Type-Options",
            "X-Frame-Options",
            "Referrer-Policy",
            "Permissions-Policy",
            "Cross-Origin-Opener-Policy",
            "Content-Security-Policy",
        ):
            with self.subTest(header=header):
                self.assertIn(header, snippet)
                self.assertNotIn(
                    header,
                    config,
                    "the header set lives in one snippet, never inline",
                )


class ZonesTest(unittest.TestCase):
    """R6: four http-level zones, two keys per limiter."""

    def test_the_four_zones_are_declared_at_http_level(self) -> None:
        config = text(CONFIG)
        top = http_level(config)
        for directive in (
            "limit_req_zone $binary_remote_addr zone=api_ip:10m rate=60r/m;",
            "limit_req_zone $server_name zone=api_global:10m rate=50r/s;",
            "limit_conn_zone $binary_remote_addr zone=api_conn_ip:10m;",
            "limit_conn_zone $server_name zone=api_conn_all:10m;",
        ):
            with self.subTest(directive=directive):
                self.assertIn(directive, top)
                self.assertEqual(
                    config.count(directive),
                    1,
                    "a zone is declared once, in the http prefix, never in a server",
                )


class ApiLocationTest(unittest.TestCase):
    """The door itself: one prefix location, proxy, both limiters, no-store."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.config = text(CONFIG)
        cls.api = block(cls.config, API_LOCATION)

    def test_it_is_in_the_https_server_after_the_tls_listeners(self) -> None:
        self.assertGreater(
            self.config.index(API_LOCATION),
            self.config.index("listen 443 ssl"),
            "the API door lives in the HTTPS server, not the redirect one",
        )

    def test_it_proxies_to_the_loopback_service(self) -> None:
        self.assertIn("proxy_pass http://127.0.0.1:8091;", self.api)
        self.assertEqual(
            self.config.count("proxy_pass "),
            1,
            "the draw endpoint is the vhost's only upstream",
        )

    def test_it_takes_get_only(self) -> None:
        self.assertIn("limit_except GET {", self.api)
        self.assertIn("deny all;", block(self.api, "limit_except GET"))

    def test_both_request_limiters_carry_their_bursts(self) -> None:
        self.assertIn("limit_req zone=api_ip burst=20 nodelay;", self.api)
        self.assertIn("limit_req zone=api_global burst=100 nodelay;", self.api)

    def test_both_connection_limiters_are_set(self) -> None:
        self.assertIn("limit_conn api_conn_ip 10;", self.api)
        self.assertIn("limit_conn api_conn_all 100;", self.api)

    def test_a_refused_request_is_429_and_a_refused_connection_is_503(self) -> None:
        self.assertIn("limit_req_status 429;", self.api)
        self.assertIn("limit_conn_status 503;", self.api)

    def test_it_is_no_store_with_expires_off(self) -> None:
        self.assertIn("expires off;", self.api)
        self.assertIn('add_header Cache-Control "no-store" always;', self.api)

    def test_exactly_one_cache_control_reaches_the_client(self) -> None:
        # The service sends `no-store` too; hiding it here and setting it here
        # keeps one header on the wire instead of two identical ones.
        self.assertIn("proxy_hide_header Cache-Control;", self.api)

    def test_it_includes_the_header_snippet(self) -> None:
        # A location-level add_header cancels the server-level set; the include
        # is what keeps CSP and the rest on the API response.
        self.assertIn("include snippets/faal.navidam.ir.headers.conf;", self.api)

    def test_upstream_errors_pass_through_untouched(self) -> None:
        self.assertIn("proxy_intercept_errors off;", self.api)

    def test_no_client_address_is_forwarded(self) -> None:
        # The header is explicitly emptied (nginx would otherwise forward a
        # client-supplied one), and uvicorn runs --no-proxy-headers.
        self.assertIn('proxy_set_header X-Forwarded-For "";', self.api)
        self.assertNotIn("proxy_set_header X-Real-IP", self.api)
        self.assertNotIn("proxy_set_header X-Forwarded-For $remote_addr", self.config)

    def test_the_draw_leaves_no_error_log_line_with_the_query(self) -> None:
        # A passed limit or a dead upstream writes "limiting requests ...
        # client: ..., request: GET /api/v1/draw?exclude=N" to the error log.
        # A location-level log at `crit` drops those and keeps a real emergency.
        self.assertIn("error_log /var/log/nginx/faal-api.error.log crit;", self.api)
        self.assertIn("limit_req_log_level warn;", self.api)
        self.assertIn("limit_conn_log_level warn;", self.api)

    def test_the_draw_is_logged_by_status_only(self) -> None:
        # R12: no stored client address and no `exclude` query, but an operator
        # must still be able to see refusals. The format is the status alone.
        self.assertIn("access_log /var/log/nginx/faal-api.access.log status_only;", self.api)
        self.assertIn("log_format status_only '\"$status\"';", http_level(self.config))
        self.assertNotIn("$remote_addr", http_level(self.config).split("log_format")[-1])
        # `error_page = @name` starts a new location that inherits the server
        # log, so the refusals need their own line too.
        for selector in (RATE_LIMITED, UNAVAILABLE):
            self.assertIn(
                "access_log /var/log/nginx/faal-api.access.log status_only;",
                block(self.config, selector),
                selector,
            )

    def test_plain_http_is_not_logged(self) -> None:
        # The :80 server only redirects, but its access line would carry the
        # address and any `exclude` query.
        start = self.config.index("server {\n    listen 80;")
        self.assertIn("access_log off;", block(self.config[start:], "server {"))


class ErrorBodyTest(unittest.TestCase):
    """R5/R8 wording: nginx's own refusals are the contract's JSON bodies."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.config = text(CONFIG)

    def test_a_passed_limit_maps_to_the_rate_limited_location(self) -> None:
        self.assertIn("error_page 429 = @api_rate_limited;", self.config)

    def test_a_dead_or_timed_out_upstream_maps_to_unavailable(self) -> None:
        self.assertIn("error_page 502 503 504 = @api_unavailable;", self.config)

    def test_the_429_body_is_the_contract_grammar(self) -> None:
        body = block(self.config, RATE_LIMITED)
        payload = quoted_body(body)
        self.assertEqual(payload["error"]["code"], "rate_limited")
        self.assertTrue(payload["error"]["message"])
        self.assertIn("return 429 '", body)
        self.assertIn('add_header Retry-After "2" always;', body)
        self.assertIn('add_header Cache-Control "no-store" always;', body)
        self.assertIn("include snippets/faal.navidam.ir.headers.conf;", body)
        self.assertIn("default_type application/json;", body)

    def test_the_503_body_is_the_contract_grammar(self) -> None:
        body = block(self.config, UNAVAILABLE)
        payload = quoted_body(body)
        self.assertEqual(payload["error"]["code"], "unavailable")
        self.assertTrue(payload["error"]["message"])
        self.assertIn("return 503 '", body)
        self.assertIn('add_header Retry-After "2" always;', body)
        self.assertIn('add_header Cache-Control "no-store" always;', body)
        self.assertIn("include snippets/faal.navidam.ir.headers.conf;", body)
        self.assertIn("default_type application/json;", body)

    def test_bare_api_is_the_same_json_404(self) -> None:
        # `^~ /api/` does not match `/api`: without this it is the root page's
        # HTML 404, logged with whatever query it carried.
        bare = block(self.config, "location = /api")
        self.assertEqual(quoted_body(bare)["error"]["code"], "unavailable")
        self.assertIn("access_log off;", bare)
        self.assertIn('add_header Cache-Control "no-store" always;', bare)

    def test_unknown_api_paths_are_a_json_404(self) -> None:
        # PLAN §5: outside /api/v1/ but under /api/ is JSON, never HTML.
        fallback = block(self.config, "location ^~ /api/")
        self.assertIn("default_type application/json;", fallback)
        self.assertIn("add_header Cache-Control \"no-store\" always;", fallback)
        payload = quoted_body(fallback)
        self.assertEqual(payload["error"]["code"], "unavailable")

    def test_the_api_trees_are_never_public(self) -> None:
        # server/ and .venv/ sit at the web root after a deploy; the root
        # location must never serve them.
        for selector in ("location ^~ /server/", "location ^~ /.venv/",
                         "location = /pyproject.toml", "location = /uv.lock"):
            self.assertIn("deny all;", block(self.config, selector), selector)

    def test_the_non_api_404_page_is_unchanged(self) -> None:
        self.assertIn("error_page 404 /404.html;", self.config)
        self.assertNotIn("404 = @", self.config)

    def test_error_pages_cannot_loop(self) -> None:
        # The handlers return the same status they are reached for, so the loop
        # guard is nginx's own default; declaring it would hide a typo instead.
        self.assertNotIn("recursive_error_pages on;", self.config)


class UnitFileTest(unittest.TestCase):
    """The unit must actually boot: Environment= does not expand specifiers."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.unit = text(ROOT / "deploy" / "systemd" / "faal-api.service")

    def test_environment_values_have_no_specifiers(self) -> None:
        for line in self.unit.splitlines():
            if line.startswith("Environment="):
                self.assertNotIn("%", line, line)

    def test_the_uv_cache_is_writable_under_the_sandbox(self) -> None:
        # ProtectHome=read-only blocks ~/.cache/uv and ProtectSystem=strict makes
        # /run read-only; the unit's private /tmp is the one writable cache.
        self.assertIn("Environment=UV_CACHE_DIR=/tmp/uv-cache", self.unit)
        self.assertIn("PrivateTmp=yes", self.unit)

    def test_the_service_never_reads_forwarded_headers(self) -> None:
        self.assertIn("--no-proxy-headers", self.unit)
        self.assertIn("--no-access-log", self.unit)

    def test_the_corpus_is_the_packages_own_default(self) -> None:
        # No FAAL_API_CORPUS: server/app.py already defaults to server/corpus.json
        # beside itself, and a %h path in Environment= would stay literal.
        self.assertNotIn("FAAL_API_CORPUS=", self.unit)


class PreviewParityTest(unittest.TestCase):
    """R10: the preview's own 503 is untouched by this unit."""

    def test_the_preview_keeps_its_json_503(self) -> None:
        preview = text(ROOT / "scripts" / "preview.py")
        self.assertIn('"code": "unavailable"', preview)
        self.assertIn('"Cache-Control": "no-store"', preview)


if __name__ == "__main__":
    unittest.main()
