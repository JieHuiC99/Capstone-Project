"""FR-READ-01: Read & mine opens on a library of original graded Japanese stories."""

import pytest
from django.test import override_settings

from core import languages
from dialogue import level
from learning.reading import sample_texts

JA = languages.get("ja")
STORIES = sample_texts("ja")


def test_FR_READ_01_japanese_library_has_at_least_13_stories():
    assert len(STORIES) >= 13
    assert len({t["id"] for t in STORIES}) == len(STORIES)
    for story in STORIES:
        assert story["title"] and story["text"] and story.get("summary")
        assert story["level"] in ("N5", "N4")
    levels = [t["level"] for t in STORIES]
    assert levels.count("N5") >= 8 and levels.count("N4") >= 5


@pytest.mark.parametrize("story", STORIES, ids=[t["id"] for t in STORIES])
@override_settings(LEVEL_CHECK=True)
def test_FR_READ_01_each_story_passes_the_level_check_at_its_level(story):
    result = level.check(story["text"], story["level"], JA)
    assert result.mode != "off", "the Japanese curriculum must be loaded"
    assert result.ok, f"{story['id']} out of level: {result.words()}"


# 9 Dec: all four courses are offered, so every pack's library is checked the same way.
OTHER = {code: sample_texts(code) for code in ("ko", "zh", "en")}
LEVELS = {"ko": ("K1", "K2"), "zh": ("H1", "H2"), "en": ("A1", "A2")}


@pytest.mark.parametrize("code", sorted(OTHER))
def test_FR_READ_01_every_course_has_six_summarised_stories_at_both_levels(code):
    stories = OTHER[code]
    assert len(stories) >= 6
    assert len({t["id"] for t in stories}) == len(stories)
    for story in stories:
        assert story["title"] and story["text"] and story.get("summary")
        assert story["level"] in LEVELS[code]
    assert {t["level"] for t in stories} == set(LEVELS[code])


@pytest.mark.parametrize(
    "code,story",
    [(code, t) for code in ("zh", "en") for t in OTHER[code]],
    ids=[t["id"] for code in ("zh", "en") for t in OTHER[code]],
)
@override_settings(LEVEL_CHECK=True)
def test_FR_READ_01_chinese_and_english_stories_pass_the_level_check(code, story):
    # Korean has no level word list yet (L-81), so its stories are checked by hand.
    result = level.check(story["text"], story["level"], languages.get(code))
    assert result.mode != "off", f"the {code} curriculum must be loaded"
    assert result.ok, f"{story['id']} out of level: {result.words()}"


# 9 Dec (Phase 6): every story has its own original picture, drawn in the app from `art`.
@pytest.mark.parametrize("code", ["ja", "ko", "zh", "en"])
def test_FR_READ_01_every_story_has_an_art_key(code):
    stories = sample_texts(code)
    keys = [t.get("art") for t in stories]
    assert all(keys), f"{code}: a story has no art key"
    assert len(set(keys)) == len(keys), f"{code}: two stories share a picture"
    assert all(k.endswith(f"-{code}") for k in keys)


def test_FR_READ_01_art_keys_are_unique_across_courses():
    keys = [t["art"] for code in ("ja", "ko", "zh", "en") for t in sample_texts(code)]
    assert len(set(keys)) == len(keys)
