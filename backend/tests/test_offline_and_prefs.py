"""Offline review sync, reminders data and interface preferences (FR-FSRS-04/05, FR-UI-01)."""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import Profile
from learning.models import Card, Item, ReviewLog

pytestmark = pytest.mark.django_db


def learner_with_card(due=None):
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    item = Item.objects.create(
        level="N5", key="会う|あう", source="t", licence="t",
        content={"expression": "会う", "reading": "あう", "meaning": "to meet"},
    )  # fmt: skip
    card = Card.objects.create(user=profile, item=item, step=0, due=due or timezone.now())
    return profile, card


def rate(client, card, **extra):
    return client.post("/api/reviews/", {"card_id": card.pk, "rating": 3, **extra}, format="json")


def test_FR_FSRS_05_resent_rating_is_applied_once(client_for):
    profile, card = learner_with_card()
    client = client_for(profile.user_id)
    review_id = str(uuid.uuid4())
    first = rate(client, card, client_review_id=review_id)
    card.refresh_from_db()
    state_after_first = (card.state, card.due, card.stability)
    second = rate(client, card, client_review_id=review_id)
    card.refresh_from_db()
    assert first.status_code == second.status_code == 201
    assert ReviewLog.objects.filter(card=card).count() == 1
    assert (card.state, card.due, card.stability) == state_after_first
    assert second.data["review_id"] == first.data["review_id"]


def test_FR_FSRS_05_offline_rating_uses_the_time_it_happened(client_for):
    profile, card = learner_with_card(due=timezone.now() - timedelta(days=1))
    rated_at = timezone.now() - timedelta(hours=5)
    rate(client_for(profile.user_id), card, client_review_id=str(uuid.uuid4()),
         reviewed_at=rated_at.isoformat())  # fmt: skip
    log = ReviewLog.objects.get(card=card)
    assert abs((log.reviewed_at - rated_at).total_seconds()) < 1


@pytest.mark.parametrize(
    "offset, expected_age",
    [(timedelta(days=2), timedelta(0)), (timedelta(days=-30), timedelta(days=7))],
)
def test_FR_FSRS_05_review_time_is_bounded(client_for, offset, expected_age):
    """Future times become now; times older than 7 days are clamped to 7 days ago."""
    profile, card = learner_with_card(due=timezone.now() - timedelta(days=40))
    before = timezone.now()
    rate(client_for(profile.user_id), card, reviewed_at=(before + offset).isoformat())
    log = ReviewLog.objects.get(card=card)
    assert abs((before - expected_age) - log.reviewed_at) < timedelta(seconds=5)


def test_FR_FSRS_05_same_client_id_for_another_learner_is_independent(client_for):
    alice, alice_card = learner_with_card()
    bob = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    bob_card = Card.objects.create(user=bob, item=alice_card.item, step=0, due=timezone.now())
    shared = str(uuid.uuid4())
    rate(client_for(alice.user_id), alice_card, client_review_id=shared)
    rate(client_for(bob.user_id), bob_card, client_review_id=shared)
    assert ReviewLog.objects.count() == 2


def test_FR_FSRS_04_queue_reports_next_due_time(client_for):
    profile, card = learner_with_card(due=timezone.now() + timedelta(hours=3))
    data = client_for(profile.user_id).get("/api/reviews/due/").data
    assert data["due_count"] == 0
    assert data["next_due"] == card.due


def test_FR_UI_01_and_FR_FSRS_04_preferences_persist(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    defaults = client.get("/api/me/").data
    assert defaults["show_furigana"] is True and defaults["reminder_enabled"] is False
    response = client.patch(
        "/api/me/",
        {"show_furigana": False, "reminder_enabled": True, "reminder_time": "19:30"},
        format="json",
    )
    assert response.status_code == 200
    again = client.get("/api/me/").data
    assert again["show_furigana"] is False
    assert again["reminder_enabled"] is True and again["reminder_time"] == "19:30:00"
