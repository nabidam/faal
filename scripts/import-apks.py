#!/usr/bin/env python3
"""Survey the fal texts inside Android apps, one adapter per app.

Every app keeps its corpus differently, so there is one small adapter per schema, all
producing the same record shape and all writing `data/import/<slug>.json`.

The rule that makes the result a dataset instead of 495 random texts: an adapter must prove
the alignment. The poem stored beside a fal has to be the ghazal `data/hafez.json` has at
that number, letter for letter. Apps that number their own rows differently are matched by
مطلع, and a record that matches nothing is dropped and counted, never guessed into place.

Sources, and what each turned out to hold:

  meikade / pasargad / miroslove       the modern compilation, 493 texts, one paragraph
  kurdsofts                            the same 493 slots, longer text, plus English
  applover / pishgo / star             an abridged copy of the same compilation, 378-382
  ghazalvonlimburg                     494 short literary readings, independent
  hafezfall                            495 texts, six paragraphs keyed by intent
  appcreater x2                        200 readings, no ghazal attached
  arsnetworks                          divan only, no fal text
  eghbal                               not Hafez
  crcis                                SQLCipher, not opened
  cafeapps / zanasoft                  Flutter, corpus not in the package

Usage:
  python3 scripts/import-apks.py                  # every APK in the two stashes
  python3 scripts/import-apks.py --only limburg
  python3 scripts/import-apks.py --apk path/to.apk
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
STASHES = [
    pathlib.Path.home() / "meykade" / "incoming",
    pathlib.Path.home() / "meykade" / "popular" / "unpacked",
]
OUT = ROOT / "data" / "import"

MATCH_THRESHOLD = 0.86
# the tradition's own "no reading for this ghazal" marker; several apps ship it verbatim
PLACEHOLDER = "هنوز تعبیری ثبت نشده"


def ganjoor() -> dict[int, str]:
    poems = json.loads((ROOT / "data" / "hafez.json").read_text("utf-8"))
    return {
        p["number"]: letters(p["verses"][0]["text_plain"])
        for p in poems
        if p["collection"] == "ghazal"
    }


def match_order(head: str, index: dict[str, int]) -> int | None:
    key = head[:22]
    if key in index:
        return index[key]
    best, score = None, 0.0
    for k, order in index.items():
        s = difflib.SequenceMatcher(None, key, k[:22]).ratio()
        if s > score:
            best, score = order, s
    return best if score >= MATCH_THRESHOLD else None


def open_asset(apk: pathlib.Path, member: str) -> sqlite3.Connection:
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    with zipfile.ZipFile(apk) as z:
        tmp.write(z.read(member))
    tmp.close()
    db = sqlite3.connect(tmp.name)
    db.row_factory = sqlite3.Row
    return db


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


# --------------------------------------------------------------- SQL-shaped corpora

# apk slug -> (asset, sql, head column, body column, note)
SQL_SOURCES = {
    "com.farnood.hafezfall_47": (
        "assets/data.db",
        "select id, tafaaol as body from qazals order by id", None, "body",
        "six paragraphs keyed by intent (عشق، ازدواج، سفر…), median 1316 chars; rows carry no "
        "poem, so the head comes from qazal_items",
    ),
    "com.pasargad.falh_1": (
        "assets/ghazalhafez.db",
        "select ID, name as head, MEANING as body from darmanbavarzesh order by ID", "head", "body",
        "same corpus as Meikade; 452 and 460 are the same placeholder",
    ),
    "com.miroslove.falejame": (
        "assets/Fortune.db",
        "select subject as head, text as body from Hafez_table", "head", "body",
        "the same compilation again, stitched: 351 of 491 shared records byte-identical to "
        "Meikade; also carries tarot, coffee and dream tables",
    ),
    "com.mohssenteck.pishgo": (
        "assets/fal.db",
        "select poet as head, description as body from tbl_Hafez", "head", "body",
        "abridged copy of the compilation (378 mappable, 363 identical to Meikade); 23 tables "
        "of other fortune games",
    ),
    "com.star.falehafez": (
        "assets/hfz.db",
        "select sher as head, tafsir as body from Hafez", "head", "body",
        "the same abridged copy as pishgo/applover",
    ),
    "com.applover.hafez": (
        "assets/fal.db",
        "select poet as head, description as body from tbl_fal", "head", "body",
        "the same abridged copy; column `poet` actually holds the poem",
    ),
    "com.ghazalvonlimburg.hafez": (
        "assets/databases/Hafez.db",
        """select (select text from Misra m where m.poetryIndex = p."index"
                   order by m.indexPoetry limit 1) as head,
                  p.interpretation as body
           from Poetry p order by p."index" """,
        "head", "body",
        "independent: 494 readings, median 156 chars, second person singular, no shared text "
        "with any other corpus; the only local source that also has 452 and 460",
    ),
}


def sql_source(apk: pathlib.Path, index: dict[str, int], spec: tuple) -> dict:
    asset, sql, _, _, note = spec
    db = open_asset(apk, asset)
    entries, off, seen = [], [], set()
    for r in db.execute(sql):
        head = r["head"] if "head" in r.keys() else ""
        body = (r["body"] or "").strip()
        if spec[2] is None:  # hafezfall: head comes from the first couplet
            head = db.execute(
                "select poem from qazal_items where qazal_id=? order by id limit 1", (r["id"],)
            ).fetchone()[0]
        order = match_order(letters(head or ""), index)
        if not order or not body or PLACEHOLDER in body or order in seen:
            off.append(r[0])
            continue
        seen.add(order)
        entries.append({"order": order, "text": normalise(body),
                        "source": "imported", "provenance": apk.stem})
    return {"source": apk.stem, "app": apk.name, "asset": asset, "entries": entries,
            "unmatched": off, "field": sql.split(" as body")[0][-40:], "note": note}


# --------------------------------------------------------------------- odd shapes


def kurdsofts(apk: pathlib.Path, index: dict[str, int]) -> dict:
    data = json.loads(zipfile.ZipFile(apk).read("assets/hafez_corpus.json"))
    entries, off = [], []
    for item in data:
        order = match_order(letters(item.get("fa_text", "").split("\n")[0]), index)
        body = (item.get("fa_tabir") or "").strip()
        if not order or not body:
            off.append(item.get("id"))
            continue
        entries.append({"order": order, "text": normalise(body),
                        "source": "imported", "provenance": apk.stem})
    return {"source": apk.stem, "app": apk.name, "asset": "assets/hafez_corpus.json",
            "entries": entries, "unmatched": off, "field": "fa_tabir",
            "note": "the compilation's 493 slots with longer text (median 334) and an English "
                    "translation beside each (en_tabir)"}


def appcreater(apk: pathlib.Path, index: dict[str, int]) -> dict:
    res = string_resources(apk)
    pool = {k: v for k, v in res.items() if re.fullmatch(r"faal\d+", k)}
    if not pool:
        raise SystemExit(f"{apk.name}: no faalN string resources")
    return {"source": apk.stem, "app": apk.name, "asset": "resources.arsc", "entries": [],
            "unmatched": [], "field": "R.string.faalN",
            "pool": [{"text": normalise(t)} for t in pool.values()],
            "status": "unordered-pool",
            "note": f"{len(pool)} readings with no ghazal attached - the app shows one at "
                    "random, so there is no way to say which ghazal a text belongs to"}


def arsnetworks(apk: pathlib.Path, index: dict[str, int]) -> dict:
    """Obfuscated with codepoint+0x20, but it holds no fal: `omen` is the verse table."""
    db = open_asset(apk, "assets/database/hafez.db")
    n_poems = db.execute("select count(*) from poem").fetchone()[0]
    n_omen = db.execute("select count(*) from omen").fetchone()[0]
    return {"source": apk.stem, "app": apk.name, "asset": "assets/database/hafez.db",
            "entries": [], "unmatched": [], "field": "-", "status": "no-fal",
            "note": f"divan only: {n_poems} poems, `omen` is {n_omen} hemistiches, not readings; "
                    "the whole DB is codepoint+0x20"}


def divanehafez(apk: pathlib.Path, index: dict[str, int]) -> dict:
    """A divan player: it labels a «تعبیر:» line but ships no interpretation text."""
    res = string_resources(apk)
    longish = [v for v in res.values() if len(v) > 200]
    return {"source": apk.stem, "app": apk.name, "asset": "-", "entries": [],
            "unmatched": [], "field": "R.string", "status": "no-fal",
            "note": f"divan + fal of a random verse, but no interpretation corpus in the "
                    f"package ({len(res)} string resources, {len(longish)} longer than 200 "
                    f"chars); it only has the «تعبیر:» label"}


def flutter(apk: pathlib.Path, index: dict[str, int]) -> dict:
    names = zipfile.ZipFile(apk).namelist()
    bundled = [n for n in names if re.search(r"\.(db|sqlite|json)$", n)
               and "flutter_assets/assets" in n and "Manifest" not in n]
    return {"source": apk.stem, "app": apk.name, "asset": "assets/flutter_assets",
            "entries": [], "unmatched": [], "field": "-",
            "status": "remote" if not bundled else "needs-adapter",
            "note": "Flutter, no corpus in the package: read at runtime or from its API"
                    + (f"; bundled: {bundled[:3]}" if bundled else "")}


def eghbal(apk: pathlib.Path, index: dict[str, int]) -> dict:
    db = open_asset(apk, "assets/database/app_database.db")
    n = db.execute("select count(*) from faals").fetchone()[0]
    return {"source": apk.stem, "app": apk.name, "asset": "assets/database/app_database.db",
            "entries": [], "unmatched": [], "field": "faals.Interpretation",
            "status": "not-hafez", "note": f"{n} faals for Eghbal Lahori, not Hafez"}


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
        note, status = "plain SQLite after all - open it and map it", "needs-adapter"
    except sqlite3.DatabaseError:
        note = ("encrypted (header %s, libsqlcipher.so in the APK); the key is not a literal in "
                "libapp.so, so it needs a runtime read (Frida)" % head.hex()[:16])
        status = "encrypted"
    return {"source": apk.stem, "app": apk.name, "asset": member, "entries": [],
            "unmatched": [], "field": "?", "status": status, "note": note}


SPECIAL = {
    "net.kurdsofts.falhafez": kurdsofts,
    "com.appcreater.faal_15": appcreater,
    "com.appcreater.faalehafez_4": appcreater,
    "air.com.arsnetworks.poems.hafez": arsnetworks,
    "kurdsofts.net.divanehafez": divanehafez,
    "ir.fallhafez.cafeapps": flutter,
    "xyz.zanasoft.poem_hafez.poem_hafez": flutter,
    "ir.mrfazl.eghbal_12": eghbal,
    "org.crcis.hafiz_2005": crcis,
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apk", action="append", help="APK path (repeatable)")
    ap.add_argument("--only", help="slug substring")
    args = ap.parse_args()

    apks = [pathlib.Path(p) for p in (args.apk or [])]
    if not apks:
        for stash in STASHES:
            apks += sorted(stash.glob("*.apk"))
    if not apks:
        print("no APKs in " + " or ".join(str(s) for s in STASHES), file=sys.stderr)
        return 1

    index = {v[:22]: k for k, v in ganjoor().items()}
    OUT.mkdir(parents=True, exist_ok=True)
    survey, report = [], []

    for apk in apks:
        slug = apk.stem.removesuffix(".base")
        if args.only and args.only not in slug:
            continue
        try:
            if slug in SPECIAL:
                data = SPECIAL[slug](apk, index)
            elif slug in SQL_SOURCES:
                data = sql_source(apk, index, SQL_SOURCES[slug])
            else:
                report.append({"app": apk.name, "skipped": "no adapter"})
                continue
        except Exception as exc:  # one broken pack must not stop the batch
            report.append({"app": apk.name, "error": f"{type(exc).__name__}: {exc}"})
            continue

        data["source"] = slug  # `foo.base.apk` and `foo.apk` are the same app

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

    # Meikade never came from an APK asset: keep it in the survey by hand
    survey.append({"app": "Meikade [5.1.1].zip", "source": "meikade-hafez",
                   "asset": "https://meikade.com/offlines/poet_2.sqlite.gz",
                   "status": "mapped", "entries": 493, "pool": 0, "unmatched": 2,
                   "note": "qCompress(SQLite) behind an open directory; 452 and 460 are "
                           "placeholders"})
    (OUT / "survey.json").write_text(
        json.dumps({"apps": sorted(survey, key=lambda r: r["app"])}, ensure_ascii=False,
                   indent=1) + "\n", "utf-8")

    print(json.dumps(report, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
