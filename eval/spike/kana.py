"""Character error rate (CER) for Japanese, raw and kana-normalised.

Japanese has no spaces, so ASR accuracy is reported as CER rather than WER.
Raw CER penalises legitimate spelling variation (私 vs わたし, 一杯 vs いっぱい),
so we also compare readings: both texts are converted to katakana with
fugashi + UniDic-lite and stripped of punctuation before scoring.
"""

import re
import unicodedata

import fugashi
import jiwer

_tagger = fugashi.Tagger()
_PUNCT = re.compile(r"[\s、。．，,.!?！？「」『』・ー〜~]")
# UniDic picks the formal reading for some words; learners use the everyday one.
_READING_OVERRIDES = {"私": "ワタシ"}


def _clean(text: str) -> str:
    return _PUNCT.sub("", unicodedata.normalize("NFKC", text))


def to_katakana(text: str) -> str:
    readings = []
    for word in _tagger(_clean(text)):
        kana = (
            _READING_OVERRIDES.get(word.surface)
            or getattr(word.feature, "kana", None)
            or word.surface
        )
        readings.append(kana)
    # Hiragana -> katakana so both scripts compare equal.
    joined = "".join(readings)
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in joined)


def cer(reference: str, hypothesis: str) -> float:
    ref, hyp = _clean(reference), _clean(hypothesis)
    return round(jiwer.cer(ref, hyp), 4) if ref else float("nan")


def kana_cer(reference: str, hypothesis: str) -> float:
    ref, hyp = to_katakana(reference), to_katakana(hypothesis)
    return round(jiwer.cer(ref, hyp), 4) if ref else float("nan")


if __name__ == "__main__":
    # Self-check: same sentence written in kanji vs kana should score 0 after normalisation.
    a, b = "私は毎日学校に行きます。", "わたしはまいにちがっこうにいきます"
    print("raw CER", cer(a, b), "| kana CER", kana_cer(a, b), "|", to_katakana(a))
