"""Badges computed from existing data (FR-UI-05, Could, DRAFT)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from django.core.management import call_command

from accounts.models import Profile
from dashboard.badges import badges, longest_streak
from learning import kana_lessons
from learning.models import Card, Item, ReviewLog
from voice.models import PracticeSentence, VoiceAttempt

pytestmark = pytest.mark.django_db

T0 = datetime(2026, 11, 1, 12, 0, tzinfo=UTC)


def learner():
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5")


def review(profile, when):
    item = Item.objects.create(
        level="N5", key=f"k{uuid.uuid4().hex[:8]}", sequence=0, source="t", licence="t",
        content={"expression": "x", "reading": "x", "meaning": "m"},
    )  # fmt: skip
    card = Card.objects.create(user=profile, item=item, due=when)
    ReviewLog.objects.create(
        user=profile, card=card, rating=3, reviewed_at=when,
        state_before=Card.State.LEARNING, state_after=Card.State.LEARNING,
        stability_after=1.0, difficulty_after=5.0, due_after=when,
    )  # fmt: skip


def by_id(profile):
    return {b["id"]: b for b in badges(profile.pk, UTC)}


def test_FR_UI_05_no_badges_for_a_new_learner():
    result = by_id(learner())
    assert len(result) == 10 and not any(b["earned"] for b in result.values())
    assert result["first-steps"]["progress"] == 0 and result["first-steps"]["target"] == 10


def test_FR_UI_05_first_steps_at_ten_reviews():
    profile = learner()
    for i in range(9):
        review(profile, T0 + timedelta(minutes=i))
    assert by_id(profile)["first-steps"]["earned"] is False
    review(profile, T0 + timedelta(minutes=9))
    assert by_id(profile)["first-steps"]["earned"] is True


def test_FR_UI_05_streak_badges_use_the_longest_streak_ever():
    profile = learner()
    for day in (0, 1, 2, 10):  # a 3-day streak, then a gap
        review(profile, T0 + timedelta(days=day))
    assert longest_streak(profile.pk, UTC) == 3
    result = by_id(profile)
    assert result["on-a-roll"]["earned"] is True
    assert result["one-week"]["earned"] is False and result["one-week"]["progress"] == 3


def test_FR_UI_05_speaking_and_listening_badges():
    profile = learner()
    call_command("seed_practice_sentences")
    sentence = PracticeSentence.objects.first()
    VoiceAttempt.objects.create(user=profile, kind="listening", sentence=sentence, score=70)
    assert by_id(profile)["good-ears"]["earned"] is False
    VoiceAttempt.objects.create(user=profile, kind="listening", sentence=sentence, score=85)
    VoiceAttempt.objects.create(user=profile, kind="practice", sentence=sentence, score=40)
    result = by_id(profile)
    assert result["good-ears"]["earned"] is True and result["brave-speaker"]["earned"] is True


def test_FR_UI_05_hiragana_hero_after_every_hiragana_lesson():
    call_command("seed_kana")
    profile = learner()
    hira = [x for x in kana_lessons.lessons() if x["script"] == "hiragana"]
    for lesson in hira[:-1]:
        kana_lessons.complete_lesson(profile.pk, lesson["id"])
    assert by_id(profile)["hiragana-hero"]["earned"] is False
    kana_lessons.complete_lesson(profile.pk, hira[-1]["id"])
    result = by_id(profile)
    assert result["hiragana-hero"]["earned"] is True
    assert result["katakana-hero"]["earned"] is False


def test_FR_UI_05_badges_are_in_the_stats_api(client_for):
    response = client_for(uuid.uuid4()).get("/api/stats/?days=7")
    assert response.status_code == 200
    assert {b["id"] for b in response.data["badges"]} >= {"first-steps", "hiragana-hero"}


def test_NFR_SEC_01_badges_count_only_the_callers_data(client_for):
    alice = learner()
    for i in range(10):
        review(alice, T0 + timedelta(minutes=i))
    response = client_for(uuid.uuid4()).get("/api/stats/?days=7")
    first = next(b for b in response.data["badges"] if b["id"] == "first-steps")
    assert first["earned"] is False and first["progress"] == 0


def test_FR_UI_05_no_free_kana_badges_in_a_course_without_kana():
    korean = Profile.objects.create(user_id=uuid.uuid4(), level="K1", target_language="ko")
    result = by_id(korean)
    assert "hiragana-hero" not in result and "katakana-hero" not in result
    assert not any(b["earned"] for b in result.values())
