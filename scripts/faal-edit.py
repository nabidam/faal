#!/usr/bin/env python3
"""Apply the human review to the machine drafts and publishable text.

`data/faal-draft.json` is regenerable from the scan: it always contains the LLM's repair of
the OCR, `[نامعلوم]` included. This script is the editorial layer on top of it and is the
only place hand edits live.

Two things happen here:

  1. a mechanical cleanup that is safe for every entry — the `[نامعلوم]` that closes a block
     is almost never a gap in the text, it is the page turning into the next poem (the OCR
     ran on past the فال and dissolved into the following couplets), so it is dropped
     together with the punctuation it hangs on;
  2. explicit rewrites for the entries a human has read and marked broken (`EDITS`). A
     rewrite may repair grammar and drop a clause the scan destroyed; it may not add
     imagery, interpretation or advice that the source does not have. Whatever was cut is
     recorded in `note`, so a better scan can put it back.

Keys are **ghazal numbers**, not positions: `scripts/faal-join.py` binds every فال to its
ghazal (`ghazal = leaf - 49`, one ghazal per page), and that binding survives a re-cut.

The result is `data/faal.json` — the set the app publishes, with `reviewed` dates.

Usage:
  python3 scripts/faal-edit.py            # draft -> faal.json
  python3 scripts/faal-edit.py --check    # report only, write nothing
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DRAFT = ROOT / "data" / "faal-draft.json"
OUT = ROOT / "data" / "faal.json"
DECISIONS = ROOT / "data" / "review-decisions.json"

MARK = "[نامعلوم]"
REVIEWED = "2026-12-17"

# Entries read and corrected by the owner. `note` says what the scan lost.
# No overrides.  The eight that lived here repaired OCR damage on the stream-cut drafts; now
# that `faal-vision.py` reads the block off the page image they are not just redundant but
# wrong in two places.  Ghazal 16 had lost «و چرب‌زبانیهای کسی … نه یک دل بلکه صددل» and
# ghazal 23 had a sentence rebuilt over an unreadable stretch, which dropped the print's
# «(مزد آن گرفت جان برادر که کار کرد)».  The print is the text; keep this empty unless a
# transcription error is found and confirmed against the page.
EDITS: dict[int, dict[str, str]] = {}


# Entries the owner read and left as they were: the first 30 فال pages, minus the two
# ghazals this print carries no فال for (5, 12) and the one the geometric cut recovered and
# nobody has read yet (31, leaf 80).
#
# These dates were given to the older OCR text. They stay as a provisional set only until
# the review console (`scripts/faal-review-server.py`) puts a decision on the record; a
# `skip` there clears the date, and an `approve` replaces it with the day of the decision.
APPROVED = [g for g in range(1, 34) if g not in (5, 12, 31)]


def decisions() -> dict[int, dict]:
    """The review console's log: order -> {verdict, text, at}."""
    if not DECISIONS.is_file():
        return {}
    raw = json.loads(DECISIONS.read_text(encoding="utf-8"))
    return {int(k): v for k, v in raw.items()}


def tidy(text: str) -> str:
    text = re.sub(r"\s+", " ", text)
    text = text.replace("‹", "«").replace("›", "»")
    # the OCR prints » wherever the page has a comma; a real closing quote stays one
    out: list[str] = []
    depth = 0
    for ch in text:
        if ch == "«":
            depth += 1
            out.append(ch)
        elif ch == "»":
            if depth:
                depth -= 1
                out.append(ch)
            else:
                out.append("،")
        else:
            out.append(ch)
    text = "".join(out)
    # the block ends where the page ended; what the OCR appended is the next poem
    text = re.sub(rf"[\s،؛»]*{re.escape(MARK)}[\s،؛»]*$", "", text)
    text = re.sub(r"\s+([،؛.:])", r"\1", text)
    text = re.sub(r"([،؛])\1+", r"\1", text)
    return text.strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="report only")
    args = ap.parse_args()

    drafts = json.loads(DRAFT.read_text(encoding="utf-8"))
    decided = decisions()
    out = []
    stripped = 0
    approved = 0
    reworked = 0
    skipped = 0
    for e in drafts:
        n = e["order"]
        text = tidy(e["text"])
        if MARK in e["text"] and MARK not in text:
            stripped += 1
        rec = {
            "order": n,
            "page": e["page"],
            "text": text,
            "source": "recovered",
            "read": e.get("read", "vision"),
            "reviewed": REVIEWED if n in APPROVED else None,
        }
        if e.get("doubt"):
            rec["doubt"] = True
        if n in EDITS:
            rec["text"] = EDITS[n]["text"]
            rec["note"] = EDITS[n]["note"]
            rec["reviewed"] = REVIEWED
            rec["edited"] = REVIEWED

        # The console is newer than either list: it is the only human input made against
        # the vision transcripts, so a decision overrides APPROVED and EDITS above.
        d = decided.get(n)
        if d:
            day = (d.get("at") or "")[:10]
            if d.get("verdict") == "edit" and d.get("text"):
                rec["text"] = tidy(d["text"])
                rec["reviewed"] = day
                rec["edited"] = day
                rec["note"] = f"اصلاح دستی در بازبینی {day}"
                reworked += 1
            elif d.get("verdict") == "approve":
                rec["reviewed"] = day
                rec.pop("edited", None)
                approved += 1
            elif d.get("verdict") == "skip":
                rec["reviewed"] = None
                rec.pop("edited", None)
                skipped += 1
        # an entry that stops mid-sentence lost its tail to the page break, not to us
        rec["complete"] = bool(re.search(r"[.؟!»]$", rec["text"])) and len(rec["text"]) >= 120
        out.append(rec)

    left = [r["order"] for r in out if MARK in r["text"]]
    cut = [r["order"] for r in out if not r["complete"]]
    report = {
        "entries": len(out),
        "trailing_marker_removed": stripped,
        "edited": sorted(EDITS),
        "reviewed": sum(1 for r in out if r["reviewed"]),
        "decisions": len(decided),
        "decided_approve": approved,
        "decided_edit": reworked,
        "decided_skip": skipped,
        "unfinished": len(cut),
        "unfinished_ghazals": cut,
        "still_has_gap": len(left),
        "still_has_gap_orders": left,
        "median_chars": sorted(len(r["text"]) for r in out)[len(out) // 2],
    }
    print(json.dumps(report, ensure_ascii=False))

    if not args.check:
        tmp = OUT.with_suffix(".tmp")
        tmp.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        tmp.replace(OUT)
        print(f"wrote {OUT.relative_to(ROOT)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
