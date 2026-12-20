#!/usr/bin/env python3
"""Fetch self-hosted Hafez ghazal recitations into `audio/<voice>/`.

    make audio-fetch                               # default voice (soheil-ghassemi)
    python3 scripts/fetch-audio.py --voice soheil-ghassemi
    python3 scripts/fetch-audio.py --check         # verify all 495 files exist
    python3 scripts/fetch-audio.py --limit 5       # quick smoke fetch

Files are written to `audio/<voice>/ghazal-001.mp3` .. `ghazal-495.mp3` (plus
`manifest.json` with source URL, size and narrator attribution). The `audio/`
directory is gitignored; `make audio-sync` deploys it to the server and
`scripts/deploy.sh` protects `/audio/` from `--delete`.

Downloads use atomic `.part` files and skip already-present files with a
matching size, so re-running resumes cleanly.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
AUDIO_ROOT = ROOT / "audio"
GANJOOR_API = "https://api.ganjoor.net/api/ganjoor/poem?url=/hafez/ghazal/sh{n}&recitations=true"
TOTAL_GHAZALS = 495
USER_AGENT = "faal-audio-fetch/1"
TIMEOUT = 45
RETRIES = 3


@dataclass(frozen=True)
class VoiceSpec:
    id: str
    name: str
    ganjoor_artist: str
    source_url: str
    notes: str


VOICES: dict[str, VoiceSpec] = {
    "soheil-ghassemi": VoiceSpec(
        id="soheil-ghassemi",
        name="سهیل قاسمی",
        ganjoor_artist="سهیل قاسمی",
        source_url="https://t.me/Setiq",
        notes="495/495 on Ganjoor; channel bio states «بازنشر آزاد است».",
    ),
}

DEFAULT_VOICE = "soheil-ghassemi"


def filename_for(number: int) -> str:
    return f"ghazal-{number:03d}.mp3"


def fetch_bytes(url: str, timeout: int = TIMEOUT) -> bytes:
    last_error: Exception | None = None
    for attempt in range(1, RETRIES + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = exc
            if attempt < RETRIES:
                time.sleep(0.8 * attempt)
    raise RuntimeError(f"failed to fetch {url}: {last_error}")


def lookup_track(number: int, artist: str) -> dict[str, Any]:
    raw = fetch_bytes(GANJOOR_API.format(n=number), timeout=20)
    data = json.loads(raw.decode("utf-8"))
    for rec in data.get("recitations") or []:
        if rec.get("audioArtist") == artist and rec.get("mp3Url"):
            return {
                "number": number,
                "filename": filename_for(number),
                "source_url": rec["mp3Url"],
                "expected_bytes": rec.get("mp3SizeInBytes") or 0,
                "artist_url": rec.get("audioArtistUrl"),
            }
    raise RuntimeError(f"ghazal {number}: no Ganjoor recitation found for {artist!r}")


def download_one(
    number: int,
    voice: VoiceSpec,
    dest_dir: Path,
    existing_manifest: dict[int, dict[str, Any]],
) -> dict[str, Any]:
    target = dest_dir / filename_for(number)
    cached = existing_manifest.get(number)

    if target.is_file() and target.stat().st_size > 0:
        size = target.stat().st_size
        if cached and cached.get("size_bytes") == size and cached.get("source_url"):
            return cached
        track = lookup_track(number, voice.ganjoor_artist)
        expected = track["expected_bytes"]
        if expected == 0 or size == expected:
            return {
                "number": number,
                "filename": target.name,
                "size_bytes": size,
                "source_url": track["source_url"],
            }

    track = lookup_track(number, voice.ganjoor_artist)
    url = track["source_url"]
    data = fetch_bytes(url, timeout=TIMEOUT)
    if len(data) < 1024:
        raise RuntimeError(f"ghazal {number}: downloaded file too small ({len(data)} B)")

    part = target.with_suffix(".mp3.part")
    part.write_bytes(data)
    os.replace(part, target)
    return {
        "number": number,
        "filename": target.name,
        "size_bytes": len(data),
        "source_url": url,
    }


def load_existing_manifest(manifest_path: Path) -> dict[int, dict[str, Any]]:
    if not manifest_path.is_file():
        return {}
    try:
        doc = json.loads(manifest_path.read_text(encoding="utf-8"))
        tracks = doc.get("tracks") or []
        return {int(t["number"]): t for t in tracks if isinstance(t, dict) and "number" in t}
    except (OSError, json.JSONDecodeError, ValueError):
        return {}


def check_voice(voice: VoiceSpec, dest_dir: Path) -> int:
    missing: list[int] = []
    empty: list[int] = []
    total_bytes = 0
    for n in range(1, TOTAL_GHAZALS + 1):
        p = dest_dir / filename_for(n)
        if not p.is_file():
            missing.append(n)
            continue
        sz = p.stat().st_size
        if sz == 0:
            empty.append(n)
        total_bytes += sz
    if missing or empty:
        print(
            f"audio-check ({voice.id}): missing={len(missing)} {missing[:10]}, empty={len(empty)}",
            file=sys.stderr,
        )
        return 1
    print(f"ok: audio/{voice.id}/ has {TOTAL_GHAZALS}/{TOTAL_GHAZALS} MP3s ({total_bytes / (1024 * 1024):.1f} MB)")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Fetch Hafez ghazal recitations from Ganjoor.")
    parser.add_argument("--voice", default=DEFAULT_VOICE, choices=sorted(VOICES))
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--limit", type=int, default=0, help="Fetch only first N ghazals (testing)")
    parser.add_argument("--check", action="store_true", help="Verify all 495 MP3s exist locally")
    args = parser.parse_args(argv)

    voice = VOICES[args.voice]
    dest_dir = AUDIO_ROOT / voice.id
    if args.check:
        return check_voice(voice, dest_dir)

    dest_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = dest_dir / "manifest.json"
    existing = load_existing_manifest(manifest_path)

    upper = TOTAL_GHAZALS if args.limit <= 0 else min(args.limit, TOTAL_GHAZALS)
    numbers = list(range(1, upper + 1))

    tracks: dict[int, dict[str, Any]] = dict(existing)
    failures: list[tuple[int, str]] = []
    done = 0

    print(f"fetch-audio: {voice.id} ({voice.name}), {len(numbers)} ghazals -> {dest_dir.relative_to(ROOT)}/", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        future_map = {
            pool.submit(download_one, n, voice, dest_dir, existing): n for n in numbers
        }
        for future in concurrent.futures.as_completed(future_map):
            n = future_map[future]
            try:
                tracks[n] = future.result()
                done += 1
                if done % 25 == 0 or done == len(numbers):
                    print(f"  progress: {done}/{len(numbers)}", flush=True)
            except Exception as exc:  # noqa: BLE001
                failures.append((n, str(exc)))
                print(f"  FAIL ghazal {n}: {exc}", file=sys.stderr, flush=True)

    ordered = [tracks[n] for n in sorted(tracks)]
    total_bytes = sum(t.get("size_bytes", 0) for t in ordered)
    manifest = {
        "schema": 1,
        "voice": voice.id,
        "name": voice.name,
        "source": "ganjoor",
        "source_url": voice.source_url,
        "notes": voice.notes,
        "count": len(ordered),
        "total_bytes": total_bytes,
        "tracks": ordered,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if failures:
        print(f"fetch-audio: {len(failures)} failed (re-run to resume)", file=sys.stderr)
        return 1

    print(
        f"done: {len(ordered)} tracks, {total_bytes / (1024 * 1024):.1f} MB -> "
        f"{manifest_path.relative_to(ROOT)}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
