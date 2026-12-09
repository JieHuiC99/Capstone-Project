"""FR-LANG-01: every offered course's word list is complete enough to teach from (9 Dec)."""

import csv
from pathlib import Path

import pytest

CONTENT = Path(__file__).resolve().parent.parent / "content"
LEVELS = {"ko": {"K1", "K2"}, "zh": {"H1", "H2"}, "en": {"A1", "A2"}}


def _rows(code):
    with open(CONTENT / code / "vocab.csv", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


@pytest.mark.parametrize("code", sorted(LEVELS))
def test_FR_LANG_01_every_word_has_a_meaning_and_a_known_level(code):
    rows = _rows(code)
    assert len(rows) >= 150
    for row in rows:
        assert row["expression"].strip(), row
        assert row["meaning"].strip(), f"{code}: no meaning for {row['expression']}"
        assert row["level"] in LEVELS[code], row


@pytest.mark.parametrize("code", ["ko", "zh"])
def test_FR_LANG_01_korean_and_chinese_words_have_a_reading(code):
    missing = [r["expression"] for r in _rows(code) if not r["reading"].strip()]
    assert missing == []


@pytest.mark.parametrize("code", sorted(LEVELS))
def test_FR_LANG_01_no_word_is_listed_twice_at_one_level(code):
    seen = set()
    for row in _rows(code):
        key = (row["expression"].strip(), row["level"])
        assert key not in seen, f"{code}: duplicate {key}"
        seen.add(key)
