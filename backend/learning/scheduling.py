"""FSRS scheduling: the only code that changes a card's memory state (ADR-002).

All scheduling arithmetic is delegated to py-fsrs; this module translates
between database rows and fsrs objects and applies each rating atomically.
"""

from datetime import datetime
from importlib.metadata import version
from uuid import UUID

import fsrs
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import Profile

from .models import Card, Item, ReviewLog

SCHEDULER_VERSION = f"py-fsrs {version('fsrs')}"


def scheduler_for(profile: Profile) -> fsrs.Scheduler:
    """A scheduler using the learner's own desired retention (FR-FSRS-03)."""
    return fsrs.Scheduler(
        desired_retention=profile.desired_retention,
        enable_fuzzing=settings.FSRS_ENABLE_FUZZING,
    )


def to_fsrs(card: Card) -> fsrs.Card:
    return fsrs.Card(
        card_id=card.pk,
        state=fsrs.State(card.state),
        step=card.step,
        stability=card.stability,
        difficulty=card.difficulty,
        due=card.due,
        last_review=card.last_review,
    )


def start_of_day(now: datetime) -> datetime:
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def introduce_new_cards(profile: Profile, now: datetime | None = None) -> int:
    """Create today's new cards for the learner's level, up to the daily limit.

    Returns the number of cards created. Learners who have not chosen a level
    (onboarding not finished) get none.
    """
    if not profile.level:
        return 0
    now = now or timezone.now()
    # Cards made from the learner's own mistakes (FR-FSRS-06) don't use up new-word slots.
    created_today = (
        Card.objects.filter(user=profile, created_at__gte=start_of_day(now))
        .exclude(item__kind=Item.Kind.GRAMMAR, item__added_by__isnull=False)
        .count()
    )
    allowance = settings.FSRS_NEW_CARDS_PER_DAY - created_today
    if allowance <= 0:
        return 0
    # Kana cards come only from completed kana lessons (FR-CONT-03, learning/kana_lessons.py),
    # so a learner is never asked to recall a kana they have not been taught.
    items = list(
        Item.objects.filter(added_by__isnull=True, level=profile.level)
        .exclude(kind=Item.Kind.KANA)
        .exclude(cards__user=profile)
        .order_by("sequence", "id")[:allowance]
    )
    new_cards = [
        Card(user=profile, item=item, state=Card.State.LEARNING, step=0, due=now) for item in items
    ]
    # ignore_conflicts: a concurrent request may already have created the card.
    Card.objects.bulk_create(new_cards, ignore_conflicts=True)
    return len(new_cards)


def apply_rating(
    *,
    user_id: UUID,
    card_id: int,
    rating: int,
    duration_ms: int | None = None,
    now: datetime | None = None,
    client_review_id: UUID | None = None,
) -> tuple[Card, ReviewLog]:
    """Rate one of the learner's cards and log it, in a single transaction (FR-FSRS-02).

    Raises Card.DoesNotExist if the card does not belong to ``user_id``. If
    ``client_review_id`` was already applied, the earlier result is returned
    and nothing changes (offline sync may resend a rating, FR-FSRS-05).
    """
    now = now or timezone.now()
    with transaction.atomic():
        if client_review_id:
            done = ReviewLog.objects.filter(user_id=user_id, client_review_id=client_review_id)
            existing = done.select_related("card").first()
            if existing:
                return existing.card, existing
        # Row lock: two simultaneous ratings of the same card are applied one at a time.
        card = (
            Card.objects.select_for_update(of=("self",))
            .select_related("user")
            .get(pk=card_id, user_id=user_id)
        )
        if card.last_review and now < card.last_review:
            now = card.last_review  # an offline rating older than a newer review elsewhere
        scheduler = scheduler_for(card.user)
        before = to_fsrs(card)
        state_before = card.state
        retrievability = (
            scheduler.get_card_retrievability(before, now) if card.last_review else None
        )
        after, _ = scheduler.review_card(before, fsrs.Rating(rating), now, duration_ms)

        card.state = int(after.state)
        card.step = after.step
        card.stability = after.stability
        card.difficulty = after.difficulty
        card.due = after.due
        card.last_review = after.last_review
        card.save(update_fields=["state", "step", "stability", "difficulty", "due", "last_review"])

        log = ReviewLog.objects.create(
            user_id=user_id,
            card=card,
            rating=rating,
            reviewed_at=now,
            review_duration_ms=duration_ms,
            retrievability_before=retrievability,
            state_before=state_before,
            state_after=card.state,
            stability_after=card.stability,
            difficulty_after=card.difficulty,
            due_after=card.due,
            scheduler_version=SCHEDULER_VERSION,
            client_review_id=client_review_id,
        )
    return card, log
