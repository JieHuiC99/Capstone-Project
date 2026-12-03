"""Progress dashboard figures (FR-DASH-01, FR-DASH-02, NFR-EVAL-01)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from django.core.management import call_command
from django.db import connection

from accounts.models import Profile
from dashboard import stats
from learning.models import Card, Item, ReviewLog
from learning.scheduling import apply_rating

pytestmark = pytest.mark.django_db

NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)


def make_learner_with_history(ratings_per_card):
    """Cards reviewed on consecutive days; returns the learner's id."""
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    for index, ratings in enumerate(ratings_per_card):
        item = Item.objects.create(
            level="N5", key=f"w{index}|r{index}", sequence=index, source="t", licence="t",
            content={"expression": f"w{index}", "reading": f"r{index}", "meaning": "m"},
        )  # fmt: skip
        card = Card.objects.create(user=profile, item=item, step=0, due=NOW - timedelta(days=40))
        when = NOW - timedelta(days=30)
        for rating in ratings:
            card.refresh_from_db()
            when = max(when + timedelta(days=1), card.due)
            apply_rating(user_id=profile.pk, card_id=card.pk, rating=rating, now=when)
    return profile.pk


def recompute_retention(user_id):
    """Independent recomputation: replay each card's logs to find the state before each review."""
    logs = ReviewLog.objects.filter(user_id=user_id).order_by("card_id", "reviewed_at", "id")
    previous, n, recalled = {}, 0, 0
    for log in logs:
        before = previous.get(log.card_id, Card.State.LEARNING)
        if before == Card.State.REVIEW:
            n += 1
            recalled += log.rating != ReviewLog.Rating.AGAIN
        previous[log.card_id] = log.state_after
    return n, recalled


def test_NFR_EVAL_01_state_before_is_recorded():
    user_id = make_learner_with_history([[3, 3, 3]])
    logs = list(ReviewLog.objects.filter(user_id=user_id).order_by("reviewed_at"))
    assert logs[0].state_before == Card.State.LEARNING
    for earlier, later in zip(logs, logs[1:], strict=False):
        assert later.state_before == earlier.state_after


def test_FR_DASH_01_retention_matches_independent_recomputation():
    user_id = make_learner_with_history([[3, 3, 1, 3, 3], [3, 4, 3, 1], [4, 3, 3, 3], [3, 1, 3]])
    n, recalled = recompute_retention(user_id)
    result = stats.retention(user_id)
    assert n > 0
    assert (result["n"], result["recalled"]) == (n, recalled)
    assert result["rate"] == pytest.approx(recalled / n, abs=1e-4)
    low, high = result["ci95"]
    assert low <= result["rate"] <= high
    assert 0 < result["predicted_recall"] <= 1


def test_FR_DASH_01_reviews_per_day_matches_recount(client_for):
    user_id = make_learner_with_history([[3, 3, 3, 3], [1, 3, 3]])
    figures = stats.learner_stats(user_id, days=30, now=NOW)
    per_day = figures["reviews_per_day"]
    assert len(per_day) == 30
    counted = {}
    for log in ReviewLog.objects.filter(user_id=user_id):
        counted[log.reviewed_at.date().isoformat()] = (
            counted.get(log.reviewed_at.date().isoformat(), 0) + 1
        )
    window = {d["date"] for d in per_day}
    expected = {day: c for day, c in counted.items() if day in window}
    assert {d["date"]: d["count"] for d in per_day if d["count"]} == expected
    again = ReviewLog.objects.filter(user_id=user_id, rating=1).count()
    assert sum(d["again"] for d in per_day) == again


def test_FR_DASH_01_card_counts():
    user_id = make_learner_with_history([[3, 3, 3], [1], [3]])
    counts = stats.card_counts(user_id, NOW)
    states = list(Card.objects.filter(user_id=user_id).values_list("state", flat=True))
    assert counts["total"] == 3
    assert counts["review"] == states.count(Card.State.REVIEW)
    assert counts["learning"] + counts["relearning"] + counts["review"] == 3


def test_FR_DASH_01_api_returns_only_own_figures(client_for):
    alice = make_learner_with_history([[3, 3, 3]])
    bob = uuid.uuid4()
    mine = client_for(alice).get("/api/stats/").data
    theirs = client_for(bob).get("/api/stats/").data
    assert mine["cards"]["total"] == 1
    assert theirs["cards"]["total"] == 0 and theirs["retention"]["n"] == 0
    assert client_for(bob).get("/api/stats/?days=3").status_code == 400


def test_FR_DASH_02_readiness_formula():
    cov = {"rate": 0.5}
    ret = {"rate": 0.9, "n": 20}
    mock = {"score": 15, "max_score": 20}
    result = stats.readiness(cov, ret, mock)
    assert result["value"] == round(100 * (0.4 * 0.5 + 0.3 * 0.9 + 0.3 * 0.75))
    # With too few reviews and no mock, only coverage counts (weights renormalised).
    sparse = stats.readiness(cov, {"rate": 1.0, "n": 3}, None)
    assert sparse["value"] == 50
    assert sparse["components"]["retention"] is None
    assert stats.readiness({"rate": None}, {"rate": None, "n": 0}, None)["value"] is None


def test_FR_DASH_02_coverage_counts_review_state_bank_items():
    call_command("seed_n5")
    user_id = make_learner_with_history([[3, 3, 3]])  # adds one extra N5 item
    cov = stats.coverage(user_id, "N5")
    assert cov["items"] == Item.objects.filter(level="N5", added_by__isnull=True).count()
    assert cov["in_review"] == Card.objects.filter(user_id=user_id, state=2).count()


def test_NFR_EVAL_01_backfill_migration_logic():
    """The data migration's replay gives the same states as apply_rating records."""
    import importlib

    migration = importlib.import_module("learning.migrations.0004_backfill_state_before")
    user_id = make_learner_with_history([[3, 1, 3, 3], [4, 3]])
    recorded = dict(ReviewLog.objects.filter(user_id=user_id).values_list("id", "state_before"))
    ReviewLog.objects.update(state_before=None)

    from django.apps import apps

    migration.backfill(apps, None)
    assert dict(ReviewLog.objects.values_list("id", "state_before")) == recorded


@pytest.mark.skipif(
    connection.vendor != "sqlite",
    reason="seed_demo refuses any database but local SQLite, so it cannot touch real data.",
)
def test_FR_DASH_01_demo_seed_fills_progress_and_refuses_twice():
    from django.core.management import call_command
    from django.core.management.base import CommandError

    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    call_command("seed_demo", "--latest")
    figures = stats.learner_stats(profile.pk)
    assert figures["retention"]["n"] > 0
    assert sum(d["count"] for d in figures["reviews_per_day"]) > 20
    assert len(figures["mock_tests"]) == 1
    with pytest.raises(CommandError, match="already has reviews"):
        call_command("seed_demo", "--latest")
