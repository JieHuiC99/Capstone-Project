"""Kana-normalised character error rate and per-word feedback (FR-VOICE-03/04, NFR-ACC-01).

Japanese has no spaces, so ASR accuracy is measured as character error rate
(CER). Raw CER penalises legitimate spelling variation (私 vs わたし), so both
texts are converted to katakana readings with fugashi + UniDic and stripped of
punctuation first. This is the same normalisation the evaluation scripts use
(``eval/asr_cer.py`` imports this module), so the score a learner sees and the
figure in the report are computed identically.

The alignment is a plain Levenshtein dynamic programme with a backtrace, so
each reference kana can be marked as matched, substituted or missing. Kana
are close to morae, which gives word- and mora-level feedback (FR-VOICE-04).
"""

import re
import unicodedata
from dataclasses import dataclass

from dialogue.grammar import _tagger

# Punctuation and the long-vowel mark are ignored, exactly as in the Phase 3 spike
# (eval/spike/kana.py), so app scores and reported CER figures stay comparable.
# Consequence: vowel length (コーヒー vs コヒー) is not scored (limitation L-18).
_PUNCT = re.compile(r"[\s、。．，,.!?！？「」『』・ー〜~]")
# UniDic picks the formal reading for some words; learners use the everyday one.
READING_OVERRIDES = {"私": "ワタシ"}

MATCH, SUBSTITUTE, DELETE, INSERT = "match", "substitute", "delete", "insert"


def clean(text: str) -> str:
    return _PUNCT.sub("", unicodedata.normalize("NFKC", text))


def hira_to_kata(text: str) -> str:
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in text)


def kata_to_hira(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)


@dataclass(frozen=True)
class Word:
    surface: str
    kana: str  # katakana reading


def words(text: str) -> list[Word]:
    out = []
    for token in _tagger()(clean(text)):
        kana = (
            READING_OVERRIDES.get(token.surface)
            or getattr(token.feature, "kana", None)
            or token.surface
        )
        out.append(Word(token.surface, hira_to_kata(kana)))
    return out


def to_katakana(text: str) -> str:
    return "".join(w.kana for w in words(text))


def align(ref: str, hyp: str) -> list[tuple[str, int | None, int | None]]:
    """Levenshtein alignment as (operation, ref_index, hyp_index) steps."""
    n, m = len(ref), len(hyp)
    dist = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        dist[i][0] = i
    for j in range(m + 1):
        dist[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost = 0 if ref[i - 1] == hyp[j - 1] else 1
            dist[i][j] = min(dist[i - 1][j] + 1, dist[i][j - 1] + 1, dist[i - 1][j - 1] + cost)
    steps, i, j = [], n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0 and dist[i][j] == dist[i - 1][j - 1] + (ref[i - 1] != hyp[j - 1]):
            steps.append((MATCH if ref[i - 1] == hyp[j - 1] else SUBSTITUTE, i - 1, j - 1))
            i, j = i - 1, j - 1
        elif i > 0 and dist[i][j] == dist[i - 1][j] + 1:
            steps.append((DELETE, i - 1, None))
            i -= 1
        else:
            steps.append((INSERT, None, j - 1))
            j -= 1
    return steps[::-1]


def error_rate(ref: str, hyp: str) -> float:
    """Edit distance divided by the reference length (0 when both are empty)."""
    if not ref:
        return 0.0 if not hyp else 1.0
    edits = sum(op != MATCH for op, _, _ in align(ref, hyp))
    return edits / len(ref)


def raw_cer(reference: str, hypothesis: str) -> float:
    return error_rate(clean(reference), clean(hypothesis))


def kana_cer(reference: str, hypothesis: str) -> float:
    return error_rate(to_katakana(reference), to_katakana(hypothesis))


def score(cer: float) -> int:
    """The 0-100 score shown to the learner."""
    return max(0, round(100 * (1 - cer)))


@dataclass(frozen=True)
class Feedback:
    cer: float
    score: int
    reference_kana: str
    heard_kana: str
    words: list[dict]  # per reference word: surface, reading, ok, wrong (kana indices)
    extra: str  # kana the learner said that the reference does not contain


def feedback(reference: str, hypothesis: str) -> Feedback:
    ref_words = words(reference)
    ref_kana = "".join(w.kana for w in ref_words)
    hyp_kana = to_katakana(hypothesis)
    steps = align(ref_kana, hyp_kana)
    wrong_positions = {r for op, r, _ in steps if op in (SUBSTITUTE, DELETE)}
    extra = "".join(hyp_kana[h] for op, _, h in steps if op == INSERT)
    cer = error_rate(ref_kana, hyp_kana)

    out, offset = [], 0
    for word in ref_words:
        positions = range(offset, offset + len(word.kana))
        wrong = [p - offset for p in positions if p in wrong_positions]
        out.append(
            {
                "surface": word.surface,
                "reading": kata_to_hira(word.kana),
                "ok": not wrong,
                "wrong": wrong,
            }
        )
        offset += len(word.kana)
    return Feedback(cer, score(cer), ref_kana, hyp_kana, out, kata_to_hira(extra))
