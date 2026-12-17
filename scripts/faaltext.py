"""Shared text helpers for the fal corpora.

Two jobs only: normalise orthography (never wording), and reduce a string to bare letters so
two transcriptions of the same verse can be compared.
"""

from __future__ import annotations

import re

ARABIC = str.maketrans({"ي": "ی", "ك": "ک", "ۀ": "هٔ"})

# purely orthographic: the same word, written joined
COMPOUNDS = {
    "بزودی": "به‌زودی",
    "بطور": "به‌طور",
    "بناچار": "به‌ناچار",
    "بهرحال": "به‌هرحال",
    "بهمان": "به‌همان",
    "باین": "به‌این",
    "بآن": "به‌آن",
    "مثلا": "مثلاً",
}

PUNCT = "،؛:.,!؟«»‹›()[]{}…ـ-–—*_/\\|\"'"


def normalise(text: str) -> str:
    t = text.translate(ARABIC)
    t = t.replace("\u0640", "").replace("...", "…").replace("?", "؟")
    t = re.sub(r"\s+([،؛:.!؟])", r"\1", t)
    t = re.sub(r"([،؛:])(?=\S)", r"\1 ", t)
    t = re.sub(r"([.!؟])(?=\S)", r"\1 ", t)
    t = re.sub(r"(?<![\u0600-\u06FF])(ن?می) (\S)", "\\1\u200c\\2", t)
    t = re.sub(r"(\S) (ها|های|هایی|هایم|هایت|هایش|تر|ترین)(?=[\s،؛:.!؟]|$)", "\\1\u200c\\2", t)
    t = re.sub(r"(?<=[\u0600-\u06FF]) ی (?=[\u0600-\u06FF])", "ٔ ", t)
    for old, new in COMPOUNDS.items():
        t = re.sub(rf"(?<![\u0600-\u06FF]){old}(?![\u0600-\u06FF])", new, t)
    t = re.sub(r"\s{2,}", " ", t)
    t = re.sub(r"\s+([،؛:.!؟])", r"\1", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()


def letters(text: str) -> str:
    """Letters only. Punctuation, spaces and ZWNJ differ between transcriptions."""
    t = text.translate(ARABIC).replace("\u200c", " ").replace("\u0640", "")
    t = re.sub("[\u064B-\u0652]", "", t)
    # apps use different dashes between the two hemistiches; a poem heading is the first one
    # (this has to happen before PUNCT, which also eats the ASCII dash)
    for dash in "‐‑‒–—―−":
        t = t.replace(dash, "-")
    t = "\n".join(line.split("-")[0] for line in t.split("\n"))
    for ch in PUNCT:
        t = t.replace(ch, " ")
    keep = re.compile(r"[^a-z\u0621-\u064a\u067e\u0686\u0698\u06a9\u06af\u06c0\u06cc]")
    return keep.sub("", t.lower())


def plain(text: str) -> str:
    t = text.translate(ARABIC).replace("\u200c", " ").replace("\u0640", "")
    t = re.sub("[\u064B-\u0652]", "", t)
    t = re.sub("[^\u0600-\u06FF ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()
