"""Daily goal and streak on the learner's own local days (FR-UI-02, Could, DRAFT)."""

import uuid
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from accounts.models import Profile
from dashboard import stats
from dialogue.models import Conversation
from learning.models import Card, Item, ReviewLog

pytestmark = pytest.mark.django_db

KL = ZoneInfo("Asia/Kuala_Lumpur")  # UTC+8


def learner():
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5")


def review_at(profile, when, n=1):
    """Write review logs directly: the streak only reads review times."""
    item = Item.objects.create(
        level="N5", key=f"k{uuid.uuid4().hex[:8]}", sequence=0, source="t", licence="t",
        content={"expression": "x", "reading": "x", "meaning": "m"},
    )  # fmt: skip
    card = Card.objects.create(user=profile, item=item, due=when)
    for _ in range(n):
        ReviewLog.objects.create(
            user=profile, card=card, rating=3, reviewed_at=when,
            state_before=Card.State.LEARNING, state_after=Card.State.LEARNING,
            stability_after=1.0, difficulty_after=5.0, due_after=when,
        )  # fmt: skip


def test_FR_UI_02_streak_counts_consecutive_days():
    profile = learner()
    now = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    for days_ago in range(4):
        review_at(profile, now - timedelta(days=days_ago))
    assert stats.streak(profile.pk, now) == 4


def test_FR_UI_02_a_gap_resets_the_streak():
    profile = learner()
    now = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    for days_ago in (0, 1, 3, 4, 5):
        review_at(profile, now - timedelta(days=days_ago))
    assert stats.streak(profile.pk, now) == 2


def test_FR_UI_02_streak_stands_until_the_day_ends():
    """Nothing reviewed yet today: yesterday's streak still counts."""
    profile = learner()
    now = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    for days_ago in (1, 2):
        review_at(profile, now - timedelta(days=days_ago))
    assert stats.streak(profile.pk, now) == 2
    assert stats.streak(profile.pk, now + timedelta(days=1)) == 0


def test_FR_UI_02_days_follow_the_learners_time_zone():
    """00:30 in Kuala Lumpur is still the previous day in UTC."""
    profile = learner()
    review_at(profile, datetime(2026, 11, 19, 16, 30, tzinfo=UTC))  # 20 Nov 00:30 in KL
    review_at(profile, datetime(2026, 11, 19, 3, 0, tzinfo=UTC))  # 19 Nov 11:00 in KL
    now = datetime(2026, 11, 19, 17, 0, tzinfo=UTC)  # 20 Nov 01:00 in KL

    assert stats.streak(profile.pk, now, KL) == 2
    assert stats.activity_today(profile.pk, now, KL)["reviews"] == 1
    assert stats.streak(profile.pk, now, UTC) == 1  # both on 19 Nov in UTC
    assert stats.activity_today(profile.pk, now, UTC)["reviews"] == 2


def test_FR_UI_02_today_counts_reviews_turns_and_goal():
    profile = learner()
    now = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    review_at(profile, now - timedelta(hours=1), n=10)
    conversation = Conversation.objects.create(
        user=profile,
        transcript=[
            {"role": "user", "text": "a", "created_at": (now - timedelta(hours=2)).isoformat()},
            {
                "role": "assistant",
                "text": "b",
                "created_at": (now - timedelta(hours=2)).isoformat(),
            },
            {"role": "user", "text": "old", "created_at": (now - timedelta(days=2)).isoformat()},
        ],
    )

    # updated_at is auto_now (the real clock); move it to the test's day.
    Conversation.objects.filter(pk=conversation.pk).update(updated_at=now - timedelta(hours=2))

    today = stats.activity_today(profile.pk, now)

    assert today["reviews"] == 10
    assert today["conversation_turns"] == 1
    assert today["goal_met"] is True


def test_FR_UI_02_api_accepts_a_time_zone(client_for):
    user_id = uuid.uuid4()
    response = client_for(user_id).get("/api/stats/?days=7&tz=Asia/Kuala_Lumpur")
    assert response.status_code == 200
    assert response.data["time_zone"] == "Asia/Kuala_Lumpur"
    assert response.data["streak"] == 0
    assert response.data["today"]["goal_met"] is False


def test_FR_UI_02_unknown_time_zone_is_rejected(client_for):
    response = client_for(uuid.uuid4()).get("/api/stats/?tz=Mars/Olympus")
    assert response.status_code == 400


def test_NFR_SEC_01_streak_counts_only_the_callers_reviews(client_for):
    alice, bob = learner(), learner()
    review_at(alice, datetime.now(UTC))
    response = client_for(bob.pk).get("/api/stats/?days=7")
    assert response.data["streak"] == 0 and response.data["today"]["reviews"] == 0
