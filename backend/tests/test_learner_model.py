"""Learner model: forgetting forecast, words at risk, skills (FR-DASH-03, Could, DRAFT)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from django.core.management import call_command

from accounts.models import Profile
from dashboard.learner_model import learner_model
from learning.models import Card, Item
from voice.models import PracticeSentence, VoiceAttempt

pytestmark = pytest.mark.django_db

NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)


def card(profile, word, due, last_review=None, stability=None, level="N5"):
    item = Item.objects.create(
        level=level, key=f"{word}|{uuid.uuid4().hex[:4]}", sequence=0, source="t", licence="t",
        content={"expression": word, "reading": word, "meaning": "m"},
    )  # fmt: skip
    return Card.objects.create(
        user=profile, item=item, due=due, last_review=last_review, stability=stability,
        difficulty=5.0 if stability else None,
        state=Card.State.REVIEW if last_review else Card.State.LEARNING,
    )  # fmt: skip


@pytest.fixture
def profile():
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5")


def test_FR_DASH_03_forecast_counts_cards_falling_due_each_day(profile):
    card(profile, "overdue", NOW - timedelta(days=2))
    card(profile, "today", NOW + timedelta(hours=5))
    card(profile, "tomorrow", NOW + timedelta(days=1))
    card(profile, "in6days", NOW + timedelta(days=6, hours=1))
    card(profile, "later", NOW + timedelta(days=30))

    model = learner_model(profile.pk, UTC, NOW)

    assert [d["due"] for d in model["forecast"]] == [2, 1, 0, 0, 0, 0, 1]
    assert model["forecast"][0]["date"] == "2026-11-20"


def test_FR_DASH_03_words_at_risk_lowest_recall_first(profile):
    card(profile, "weak", NOW + timedelta(days=5), NOW - timedelta(days=20), stability=2.0)
    card(profile, "strong", NOW + timedelta(days=5), NOW - timedelta(days=1), stability=100.0)
    model = learner_model(profile.pk, UTC, NOW)
    assert [w["expression"] for w in model["at_risk"]] == ["weak", "strong"]
    assert model["at_risk"][0]["recall"] < model["at_risk"][1]["recall"]
    assert 0 < model["expected_recall"] < 1 and model["studied_cards"] == 2


def test_FR_DASH_03_skills_need_enough_data(profile):
    model = learner_model(profile.pk, UTC, NOW)
    for name in ("vocabulary", "grammar", "listening", "speaking"):
        assert model["skills"][name]["value"] is None, name


def test_FR_DASH_03_listening_skill_is_the_mean_score_with_n(profile):
    call_command("seed_practice_sentences")
    sentence = PracticeSentence.objects.first()
    for score in (60, 80, 100):
        attempt = VoiceAttempt.objects.create(
            user=profile, kind="listening", sentence=sentence, score=score
        )
        VoiceAttempt.objects.filter(pk=attempt.pk).update(created_at=NOW - timedelta(days=1))
    skill = learner_model(profile.pk, UTC, NOW)["skills"]["listening"]
    assert skill == {"value": 80, "n": 3}


def test_FR_DASH_03_only_the_current_languages_cards(profile):
    card(profile, "korean", NOW, level="K1")
    card(profile, "japanese", NOW)
    assert learner_model(profile.pk, UTC, NOW)["forecast"][0]["due"] == 1


def test_FR_DASH_03_api(client_for):
    response = client_for(uuid.uuid4()).get("/api/learner-model/?tz=Asia/Kuala_Lumpur")
    assert response.status_code == 200
    assert len(response.data["forecast"]) == 7 and "skills" in response.data
    assert client_for(uuid.uuid4()).get("/api/learner-model/?tz=Nope/Nowhere").status_code == 400


def test_NFR_SEC_01_learner_model_is_per_learner(client_for, profile):
    card(profile, "mine", NOW - timedelta(days=1))
    other = client_for(uuid.uuid4()).get("/api/learner-model/").data
    assert sum(d["due"] for d in other["forecast"]) == 0 and other["at_risk"] == []
