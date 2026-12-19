#!/usr/bin/env python3
"""The served half of `make verify-server`: one real uvicorn, two suites.

`make verify-server` has already checked the corpus, frozen the venv and run the
unittest suite. This script starts the production entry point exactly as the
systemd unit does — `uv run uvicorn server.app:app` with `FAAL_API_CORPUS`
pointing at the committed file and `--no-access-log` — on an ephemeral port,
waits for `/api/v1/health`, then hands the origin to the client:

    npm run test:contract:service        the contract suite's real-service run
    npx playwright test test/api.spec.ts the app drawing through the service

Both read `FAAL_API_ORIGIN`; `scripts/preview.py` proxies `/api/v1/*` to it, and
the Playwright config builds the app with `PUBLIC_CORPUS=http` when that env is
present. The process is stopped on any outcome. Nothing here skips: if uvicorn
does not answer, it fails.
"""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLIENT = ROOT / "client"
CORPUS = ROOT / "server" / "corpus.json"
HEALTH = "/api/v1/health"
BOOT_TIMEOUT = 30.0


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_health(origin: str, process: subprocess.Popen[bytes]) -> None:
    deadline = time.monotonic() + BOOT_TIMEOUT
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise SystemExit(f"verify-server: uvicorn exited with {process.returncode} before {HEALTH}")
        try:
            with urllib.request.urlopen(f"{origin}{HEALTH}", timeout=0.5) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.1)
    raise SystemExit(f"verify-server: {HEALTH} did not answer within {BOOT_TIMEOUT:.0f} s")


def run(command: list[str], env: dict[str, str]) -> None:
    print(f"run:  {' '.join(command)}", flush=True)
    subprocess.run(command, cwd=CLIENT, env=env, check=True)


def main() -> int:
    port = free_port()
    env = {**os.environ, "FAAL_API_CORPUS": str(CORPUS)}
    process = subprocess.Popen(
        [
            "uv",
            "run",
            "uvicorn",
            "server.app:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--no-access-log",
            "--no-proxy-headers",
        ],
        cwd=ROOT,
        env=env,
    )
    try:
        origin = f"http://127.0.0.1:{port}"
        wait_for_health(origin, process)
        child = {**env, "FAAL_API_ORIGIN": origin}
        run(["npm", "run", "test:contract:service"], child)
        run(["npx", "playwright", "test", "test/api.spec.ts"], child)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    return 0


if __name__ == "__main__":
    sys.exit(main())
