"""Shared helpers for language packs (ADR-011).

Speech and listening are scored the same way in every language: both texts are
turned into a sequence of sound *units*, aligned with the existing Levenshtein code
(``voice/kana.py``), and each reference word is marked right or wrong. Only the
units differ:

* Japanese: kana (existing ``voice/kana.py``)
* Korean: jamo (consonants and vowels inside each Hangul syllable)
* Chinese: toneless pinyin syllables
* English: words (word error rate)
"""

import re
import unicodedata
from dataclasses import dataclass

from voice.kana import DELETE, INSERT, SUBSTITUTE, Feedback, align, error_rate, score

PUNCT = re.compile(r"[\s、。．，,.!?！？「」『』・~\-—:;：；\"'()（）]")


@dataclass(frozen=True)
class Word:
    surface: str  # as written
    display: str  # what the app shows above or for the word (here: the surface itself)
    units: list[str]  # sound units, in order
    char_of_unit: list[int]  # for each unit, the index of its character in ``display``


def unit_feedback(ref_words: list[Word], hyp_units: list[str], extra_joiner: str = "") -> Feedback:
    """Align reference and heard units; mark each reference word and the characters that differ."""
    ref_units = [u for w in ref_words for u in w.units]
    steps = align(ref_units, hyp_units)
    wrong_positions = {r for op, r, _ in steps if op in (SUBSTITUTE, DELETE)}
    extra = extra_joiner.join(hyp_units[h] for op, _, h in steps if op == INSERT)
    out, offset = [], 0
    for word in ref_words:
        positions = range(offset, offset + len(word.units))
        wrong_chars = sorted(
            {word.char_of_unit[p - offset] for p in positions if p in wrong_positions}
        )
        out.append(
            {
                "surface": word.surface,
                "reading": word.display,
                "ok": not wrong_chars,
                "wrong": wrong_chars,
            }
        )
        offset += len(word.units)
    cer = error_rate(ref_units, hyp_units)
    return Feedback(cer, score(cer), "".join(ref_units), "".join(hyp_units), out, extra)


def normalise(text: str) -> str:
    return unicodedata.normalize("NFKC", text)


def has(pattern: re.Pattern, text: str) -> bool:
    return bool(pattern.search(text))


LATIN_WORD = re.compile(r"[A-Za-z]{2,}")
KANA = re.compile(r"[぀-ヿ]")
HAN = re.compile(r"[一-鿿]")
HANGUL = re.compile(r"[가-힯ᄀ-ᇿ㄰-㆏]")
