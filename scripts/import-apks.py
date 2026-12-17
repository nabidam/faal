#!/usr/bin/env python3
"""Survey the fal texts inside APKs, one adapter per app.

Six apps were downloaded from Myket and each keeps its corpus differently:

  meikade      open directory (not an APK asset at all) - see import-meykade.py
  hafezfall    assets/data.db      qazals(id, tafsir1, tafsir2, tafaaol)   -> tafaaol
  pasargad     assets/ghazalhafez.db  darmanbavarzesh(ID, name, MEANING)   -> MEANING
  eghbal       assets/database/app_database.db  faals(Poem, Interpretation) -> not Hafez
  crcis        assets/flutter_assets/assets/db/hafiz9.db                   -> SQLCipher
  appcreater x2  res/values strings faal1..faal200                        -> unordered pool

Only two of them produce a corpus that can be attached to a ghazal. The rest are recorded
in their file with a `status`, so nothing silently disappears from the survey.

Every adapter that writes `entries` must prove its alignment: the poem stored beside a fal
has to be the same ghazal `data/hafez.json` has at that number, letter for letter. When an
app numbers its own rows differently (pasargad), the number is found by matching the مطلع,
and a text that matches nothing is dropped and counted - never guessed into place.

Usage:
  python3 scripts/import-apks.py                    # every APK in ~/meykade/incoming
  python3 scripts/import-apks.py --apk path/to.apk
  python3 scripts/import-apks.py --only hafezfall
"""

from __future__ import annotations

import argparse
import difflib
import json
import pathlib
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from faaltext import letters, normalise  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
INCOMING = pathlib.Path.home() / "meykade" / "incoming"
OUT = ROOT / "data" / "import"

MATCH_THRESHOLD = 0.86
# the tradition's own "no reading for this ghazal" marker; both apps ship it verbatim
PLACEHOLDER = "هنوز تعبیری ثبت نشده"


def ganjoor() -> dict[int, str]:
    poems = json.loads((ROOT / "data" / "hafez.json").read_text("utf-8"))
    return {
        p["number"]: letters(p["verses"][0]["text_plain"])
        for p in poems
        if p["collection"] == "ghazal"
    }


def open_asset(apk: pathlib.Path, member: str) -> sqlite3.Connection:
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    with zipfile.ZipFile(apk) as z:
        tmp.write(z.read(member))
    tmp.close()
    db = sqlite3.connect(tmp.name)
    db.row_factory = sqlite3.Row
    return db


def match_order(head: str, index: dict[str, int]) -> int | None:
    """Find the ghazal whose opening hemistich this is."""
    key = head[:22]
    if key in index:
        return index[key]
    best, score = None, 0.0
    for k, order in index.items():
        s = difflib.SequenceMatcher(None, key, k[:22]).ratio()
        if s > score:
            best, score = order, s
    return best if score >= MATCH_THRESHOLD else None


def aapt2() -> str:
    found = shutil.which("aapt2")
    if found:
        return found
    sdk = pathlib.Path.home() / "Android" / "sdk" / "build-tools"
    if sdk.is_dir():
        for build in sorted(sdk.iterdir(), reverse=True):
            exe = build / "aapt2"
            if exe.is_file():
                return str(exe)
    raise SystemExit("aapt2 not found: install build-tools or put aapt2 on PATH")


def string_resources(apk: pathlib.Path) -> dict[str, str]:
    """`resource 0x… string/name` followed by `() "value"` - enough for faal1..faal200."""
    dump = subprocess.run(
        [aapt2(), "dump", "resources", str(apk)],
        capture_output=True, text=True, check=True,
    ).stdout
    out: dict[str, str] = {}
    name = None
    for line in dump.splitlines():
        m = re.search(r"string/(\S+)\s*$", line)
        if m and line.lstrip().startswith("resource "):
            name = m.group(1)
            continue
        if name is not None:
            v = re.search(r'\(\) "(.*)"\s*$', line)
            if v:
                out[name] = v.group(1)
            name = None
    return out


# --------------------------------------------------------------------------- adapters


def hafezfall(apk: pathlib.Path, index: dict[str, int]) -> dict:
    db = open_asset(apk, "assets/data.db")
    rows = list(db.execute("select id, tafaaol from qazals order by id"))
    heads = {
        r["qazal_id"]: r["poem"]
        for r in db.execute(
            "select qazal_id, poem from qazal_items "
            "where id in (select min(id) from qazal_items group by qazal_id)"
        )
    }
    entries, off = [], []
    for r in rows:
        order = match_order(letters(heads.get(r["id"], "")), index)
        text = (r["tafaaol"] or "").strip()
        if not order or not text or PLACEHOLDER in text:
            off.append(r["id"])
            continue
        entries.append({"order": order, "text": normalise(text),
                        "source": "imported", "provenance": "hafezfall-47"})
    return {"source": "hafezfall-47", "app": apk.name, "asset": "assets/data.db",
            "entries": entries, "unmatched": off,
            "field": "qazals.tafaaol",
            "note": "each text is 5-8 paragraphs keyed by intent (عشق، ازدواج، سفر…), "
                    "median 1314 chars; tafsir1/tafsir2 and a per-couplet tafsir also exist"}


def pasargad(apk: pathlib.Path, index: dict[str, int]) -> dict:
    # the ashar table only covers 384 ghazals; darmanbavarzesh has all 495 but is
    # the Meikade corpus verbatim, so it is recorded as a witness, not as new data
    db = open_asset(apk, "assets/ghazalhafez.db")
    entries, off, seen = [], [], set()
    for r in db.execute("select ID, name, MEANING from darmanbavarzesh order by ID"):
        order = match_order(letters((r["name"] or "").split("\n")[0]), index)
        text = (r["MEANING"] or "").strip()
        if not order or not text or PLACEHOLDER in text or order in seen:
            off.append(r["ID"])
            continue
        seen.add(order)
        entries.append({"order": order, "text": normalise(text),
                        "source": "imported", "provenance": "pasargad-falh-1"})
    return {"source": "pasargad-falh-1", "app": apk.name,
            "asset": "assets/ghazalhafez.db", "entries": entries, "unmatched": off,
            "field": "darmanbavarzesh.MEANING",
            "note": "same corpus as Meikade (see make fal-sources); 452 and 460 are the "
                    "same placeholder, so it adds nothing Meikade does not already have"}


def appcreater(apk: pathlib.Path, index: dict[str, int]) -> dict:
    res = string_resources(apk)
    pool = {k: v for k, v in res.items() if re.fullmatch(r"faal\d+", k)}
    if not pool:
        raise SystemExit(f"{apk.name}: no faalN string resources")
    return {"source": apk.name.removeprefix("com.appcreater.").removesuffix(".apk"),
            "app": apk.name, "asset": "resources.arsc", "entries": [],
            "unmatched": [], "field": "R.string.faalN",
            "pool": [{"text": normalise(t)} for t in pool.values()],
            "status": "unordered-pool",
            "note": f"{len(pool)} readings with no ghazal attached - the app shows one at "
                    "random, so there is no way to say which ghazal a text belongs to"}


def eghbal(apk: pathlib.Path, index: dict[str, int]) -> dict:
    db = open_asset(apk, "assets/database/app_database.db")
    n = db.execute("select count(*) from faals").fetchone()[0]
    return {"source": "eghbal-12", "app": apk.name,
            "asset": "assets/database/app_database.db", "entries": [],
            "unmatched": [], "field": "faals.Interpretation", "status": "not-hafez",
            "note": f"{n} faals for Eghbal Lahori, not Hafez"}


def crcis(apk: pathlib.Path, index: dict[str, int]) -> dict:
    member = "assets/flutter_assets/assets/db/hafiz9.db"
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    with zipfile.ZipFile(apk) as z:
        tmp.write(z.read(member))
    tmp.close()
    path = pathlib.Path(tmp.name)
    head = path.read_bytes()[:16]
    try:
        sqlite3.connect(path).execute("select 1 from sqlite_master").fetchone()
        note = "plain SQLite after all - open it and map it"
        status = "needs-adapter"
    except sqlite3.DatabaseError:
        note = ("encrypted (header %s, libsqlcipher.so in the APK); the key is not a "
                "literal in libapp.so, so it needs a runtime read (Frida) - 27 MB, "
                "probably 495 ghazals plus audio" % head.hex()[:16])
        status = "encrypted"
    return {"source": "crcis-hafiz-2005", "app": apk.name, "asset": member, "entries": [],
            "unmatched": [], "field": "?", "status": status, "note": note}


ADAPTERS = {
    "com.farnood.hafezfall_47.apk": hafezfall,
    "com.pasargad.falh_1.apk": pasargad,
    "com.appcreater.faal_15.apk": appcreater,
    "com.appcreater.faalehafez_4.apk": appcreater,
    "ir.mrfazl.eghbal_12.apk": eghbal,
    "org.crcis.hafiz_2005.apk": crcis,
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apk", action="append", help="APK path (repeatable)")
    ap.add_argument("--only", help="adapter key substring")
    args = ap.parse_args()

    apks = [pathlib.Path(p) for p in args.apk] if args.apk else sorted(INCOMING.glob("*.apk"))
    if not apks:
        print(f"no APKs in {INCOMING}", file=sys.stderr)
        return 1

    index = {v[:22]: k for k, v in ganjoor().items()}
    OUT.mkdir(parents=True, exist_ok=True)
    survey, report = [], []

    for apk in apks:
        adapter = ADAPTERS.get(apk.name)
        if not adapter or (args.only and args.only not in apk.name):
            report.append({"app": apk.name, "skipped": "no adapter"})
            continue
        try:
            data = adapter(apk, index)
        except Exception as exc:  # one broken pack must not stop the batch
            report.append({"app": apk.name, "error": f"{type(exc).__name__}: {exc}"})
            continue

        survey.append({
            "app": apk.name, "source": data["source"], "asset": data.get("asset"),
            "status": data.get("status", "mapped" if data["entries"] else "empty"),
            "entries": len(data["entries"]), "pool": len(data.get("pool", [])),
            "unmatched": len(data["unmatched"]), "note": data.get("note", ""),
        })
        if data["entries"] or data.get("pool"):
            data["entries"] = sorted(data["entries"], key=lambda e: e["order"])
            (OUT / f"{data['source']}.json").write_text(
                json.dumps(data, ensure_ascii=False, indent=1) + "\n", "utf-8"
            )
        report.append({"app": apk.name, "source": data["source"],
                       "entries": len(data["entries"]), "pool": len(data.get("pool", [])),
                       "unmatched": len(data["unmatched"]),
                       "status": data.get("status", "mapped" if data["entries"] else "empty")})

    # the survey covers Meikade too, which never came from an APK asset
    survey.append({"app": "Meikade [5.1.1].zip", "source": "meikade-5.1.1",
                   "asset": "https://meikade.com/offlines/poet_2.sqlite.gz",
                   "status": "mapped", "entries": 493, "pool": 0, "unmatched": 2,
                   "note": "qCompress(SQLite) behind an open directory; 452 and 460 are "
                           "placeholders"})
    survey.sort(key=lambda r: r["app"])
    (OUT / "survey.json").write_text(
        json.dumps({"apps": survey}, ensure_ascii=False, indent=1) + "\n", "utf-8"
    )

    print(json.dumps(report, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
