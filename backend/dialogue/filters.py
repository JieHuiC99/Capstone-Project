"""Output language filter for dialogue replies (L-14).

Small CPU-feasible models sometimes ignore the instruction to answer in
simple Japanese and mix in English or Chinese. A reply is rejected when:

* it contains a Latin-script word (two or more ASCII letters), or
* it contains CJK characters but no kana at all (likely Chinese), or
* it contains Hangul, or
* it is empty.

The check is deliberately simple and conservative: it never edits a reply,
it only decides whether to retry or fall back to an authored line.
"""

import re

LATIN_WORD = re.compile(r"[A-Za-z]{2,}")
KANA = re.compile(r"[぀-ヿ]")
CJK = re.compile(r"[一-鿿]")
HANGUL = re.compile(r"[가-힯]")


def language_problem(text: str) -> str | None:
    """Return why ``text`` is not acceptable Japanese output, or None if it is."""
    if not text.strip():
        return "empty"
    if LATIN_WORD.search(text):
        return "latin"
    if HANGUL.search(text):
        return "hangul"
    if CJK.search(text) and not KANA.search(text):
        return "no_kana"
    return None
