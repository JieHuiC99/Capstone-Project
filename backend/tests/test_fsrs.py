"""FSRS flashcards: content seeding, due queue and ratings (FR-CONT-01, FR-FSRS-01..03)."""

import uuid
from datetime import UTC, datetime, timedelta

import fsrs
import pytest
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.utils import timezone

from accounts.models import Profile
from learning.models import Card, Item, ReviewLog
from learning.scheduling import apply_rating, introduce_new_cards

pytestmark = pytest.mark.django_db

DUE_URL = "/api/reviews/due/"
REVIEW_URL = "/api/reviews/"


def make_items(n: int, level: str = "N5") -> list[Item]:
    return [
        Item.objects.create(
            level=level,
            key=f"word{i}|reading{i}",
            content={"expression": f"word{i}", "reading": f"reading{i}", "meaning": f"meaning {i}"},
            sequence=i,
            source="test fixture",
            licence="test",
        )
        for i in range(n)
    ]


def learner(level: str = "N5", retention: float = 0.9) -> Profile:
    return Profile.objects.create(user_id=uuid.uuid4(), level=level, desired_retention=retention)


# --- FR-CONT-01: seeded content with provenance ------------------------------------


def test_FR_CONT_01_seed_loads_n5_items_with_provenance():
    call_command("seed_n5")
    items = Item.objects.filter(level="N5")
    assert items.count() >= 100
    assert not items.filter(source="").exists()
    assert not items.filter(licence="").exists()

    first_count = items.count()
    call_command("seed_n5")  # idempotent: no duplicates on a second run
    assert Item.objects.filter(level="N5").count() == first_count


# --- FR-FSRS-01: the due queue -----------------------------------------------------


def test_FR_FSRS_01_queue_introduces_new_cards_up_to_daily_limit(client_for):
    make_items(25)
    profile = learner()
    response = client_for(profile.user_id).get(DUE_URL)

    assert response.status_code == 200
    assert response.data["due_count"] == 10  # FSRS_NEW_CARDS_PER_DAY in test settings
    assert [c["expression"] for c in response.data["cards"]] == [f"word{i}" for i in range(10)]

    client_for(profile.user_id).get(DUE_URL)  # asking again does not add more today
    assert Card.objects.filter(user=profile).count() == 10


def test_FR_FSRS_01_no_new_cards_before_onboarding(client_for):
    make_items(5)
    profile = learner(level="")
    response = client_for(profile.user_id).get(DUE_URL)
    assert response.data["due_count"] == 0
    assert not Card.objects.filter(user=profile).exists()


def test_FR_FSRS_01_queue_contains_only_callers_due_cards_in_due_order(client_for):
    items = make_items(4)
    me, other = learner(), learner()
    now = timezone.now()
    older = Card.objects.create(user=me, item=items[0], step=0, due=now - timedelta(days=2))
    newer = Card.objects.create(user=me, item=items[1], step=0, due=now - timedelta(hours=1))
    Card.objects.create(user=me, item=items[2], step=0, due=now + timedelta(days=3))  # not due
    Card.objects.create(user=other, item=items[0], step=0, due=now - timedelta(days=5))
    Item.objects.exclude(pk__in=[i.pk for i in items[:3]]).delete()  # nothing new to introduce

    response = client_for(me.user_id).get(DUE_URL)
    assert [c["id"] for c in response.data["cards"]] == [older.pk, newer.pk]


# --- FR-FSRS-02: rating a card -----------------------------------------------------


def test_FR_FSRS_02_stored_state_matches_py_fsrs_reference():
    """After every rating, the stored card equals py-fsrs's own output."""
    profile = learner(retention=0.9)
    start = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=start)

    reference = fsrs.Card(card_id=card.pk, due=start)
    scheduler = fsrs.Scheduler(desired_retention=0.9, enable_fuzzing=False)
    ratings = [3, 3, 1, 3, 4]  # Good, Good, Again, Good, Easy
    when = start
    for rating in ratings:
        reference, _ = scheduler.review_card(reference, fsrs.Rating(rating), when)
        stored, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=rating, now=when)

        assert stored.state == int(reference.state)
        assert stored.step == reference.step
        assert stored.due == reference.due
        assert stored.last_review == reference.last_review
        assert stored.stability == pytest.approx(reference.stability)
        assert stored.difficulty == pytest.approx(reference.difficulty)
        when = reference.due + timedelta(minutes=5)  # review a little after it falls due

    assert ReviewLog.objects.filter(card=card).count() == len(ratings)


@pytest.mark.parametrize("duration", [10 * 60 * 1000 + 1, 3_600_000, -5])
def test_FR_FSRS_02_overlong_answer_time_is_ignored_not_rejected(client_for, duration):
    """Phone test 11 Nov: a card left on screen > 10 min made the rating fail with 400."""
    profile = learner()
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=timezone.now())

    response = client_for(profile.user_id).post(
        REVIEW_URL, {"card_id": card.pk, "rating": 3, "duration_ms": duration}, format="json"
    )

    assert response.status_code == 201
    assert ReviewLog.objects.get(card=card).review_duration_ms is None


def test_FR_FSRS_02_rating_via_api_updates_card_and_appends_one_log(client_for):
    profile = learner()
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=timezone.now())

    response = client_for(profile.user_id).post(
        REVIEW_URL, {"card_id": card.pk, "rating": 3, "duration_ms": 4200}, format="json"
    )
    assert response.status_code == 201
    log = ReviewLog.objects.get(card=card)
    assert (log.rating, log.review_duration_ms, log.retrievability_before) == (3, 4200, None)
    assert log.scheduler_version.startswith("py-fsrs ")
    card.refresh_from_db()
    assert card.last_review is not None and card.stability is not None


def test_FR_FSRS_02_retrievability_recorded_before_later_reviews():
    profile = learner()
    t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=t0)
    first, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=3, now=t0)
    _, log = apply_rating(
        user_id=profile.user_id, card_id=card.pk, rating=3, now=first.due + timedelta(days=1)
    )
    assert 0.0 < log.retrievability_before < 1.0


@pytest.mark.parametrize("rating", [0, 5, "Good"])
def test_FR_FSRS_02_invalid_rating_rejected(client_for, rating):
    profile = learner()
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=timezone.now())
    response = client_for(profile.user_id).post(
        REVIEW_URL, {"card_id": card.pk, "rating": rating}, format="json"
    )
    assert response.status_code == 400
    assert not ReviewLog.objects.exists()


def test_FR_FSRS_02_duplicate_card_for_same_user_and_item_rejected():
    profile, item = learner(), make_items(1)[0]
    Card.objects.create(user=profile, item=item, step=0, due=timezone.now())
    with pytest.raises(IntegrityError), transaction.atomic():
        Card.objects.create(user=profile, item=item, step=0, due=timezone.now())


def test_NFR_SEC_01_cannot_rate_another_users_card(client_for):
    owner, attacker = learner(), learner()
    card = Card.objects.create(user=owner, item=make_items(1)[0], step=0, due=timezone.now())

    response = client_for(attacker.user_id).post(
        REVIEW_URL, {"card_id": card.pk, "rating": 4}, format="json"
    )
    assert response.status_code == 404
    assert not ReviewLog.objects.exists()


# --- FR-FSRS-03: desired retention -------------------------------------------------


def test_FR_FSRS_03_higher_desired_retention_gives_shorter_interval():
    item = make_items(1)[0]
    t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
    intervals = {}
    for retention in (0.80, 0.95):
        profile = learner(retention=retention)
        card = Card.objects.create(user=profile, item=item, step=0, due=t0)
        when = t0
        for _ in range(4):  # graduate the card to Review state with repeated Good ratings
            card, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=3, now=when)
            when = card.due
        intervals[retention] = card.due - card.last_review

    assert intervals[0.95] < intervals[0.80]


def test_FR_FSRS_01_introduce_new_cards_respects_level():
    make_items(3, level="N5")
    make_items(3, level="N4")
    profile = learner(level="N4")
    assert introduce_new_cards(profile) == 3
    assert set(Card.objects.filter(user=profile).values_list("item__level", flat=True)) == {"N4"}


# --- FR-FSRS-01/02: learning steps come back in the same session (Anki's learn-ahead) ---


def test_FR_FSRS_01_hard_card_returns_in_the_same_session(client_for):
    profile = learner()
    card = Card.objects.create(user=profile, item=make_items(1)[0], step=0, due=timezone.now())
    client = client_for(profile.user_id)
    rated = client.post(REVIEW_URL, {"card_id": card.pk, "rating": 2}, format="json").data
    # Hard keeps the card in its learning steps, a few minutes away, with fresh interval labels.
    assert rated["card"]["state"] != Card.State.REVIEW
    assert set(rated["card"]["preview"]) == {1, 2, 3, 4}
    queue = client.get(DUE_URL).data["cards"]
    assert [c["id"] for c in queue] == [card.pk]


def test_FR_FSRS_01_learn_ahead_does_not_pull_review_cards_forward(client_for):
    profile = learner()
    soon = timezone.now() + timedelta(minutes=10)
    review = Card.objects.create(
        user=profile, item=make_items(1)[0], state=Card.State.REVIEW, stability=5.0,
        difficulty=5.0, due=soon, last_review=timezone.now() - timedelta(days=5),
    )  # fmt: skip
    queue = client_for(profile.user_id).get(DUE_URL).data["cards"]
    assert review.pk not in [c["id"] for c in queue]


def test_FR_FSRS_01_learning_card_beyond_learn_ahead_waits(client_for):
    profile = learner()
    later = Card.objects.create(
        user=profile, item=make_items(1)[0], step=1, due=timezone.now() + timedelta(hours=1)
    )
    queue = client_for(profile.user_id).get(DUE_URL).data["cards"]
    assert later.pk not in [c["id"] for c in queue]
