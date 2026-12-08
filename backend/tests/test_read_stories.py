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
