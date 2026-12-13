"""FSRS scheduling: the only code that changes a card's memory state (ADR-002).

All scheduling arithmetic is delegated to py-fsrs; this module translates
between database rows and fsrs objects and applies each rating atomically.
"""

import hashlib
from datetime import datetime, timedelta
from importlib.metadata import version
from uuid import UUID

import fsrs
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import Profile

from .models import Card, Item, ReviewLog, not_course_kinds

SCHEDULER_VERSION = f"py-fsrs {version('fsrs')}"


def scheduler_for(profile: Profile, language: str | None = None) -> fsrs.Scheduler:
    """A scheduler with the learner's own options for a language (FR-FSRS-03/07): desired
    retention, learning and relearning steps and the maximum interval (learning/decks.py)."""
    from .decks import deck_for, scheduler_from

    return scheduler_from(profile, deck_for(profile, language), settings.FSRS_ENABLE_FUZZING)


# --- NFR-EVAL-02: Leitner baseline arm -----------------------------------------------
LEITNER_DAYS = {1: 1, 2: 2, 3: 4, 4: 8, 5: 16}  # box -> days until the next review
LEITNER_RELEARN = timedelta(minutes=10)  # a forgotten card comes back in the same session
LEITNER_VERSION = "leitner-v1"


def study_arm(profile: Profile, item: Item) -> str:
    """The card's arm: a stable hash of (learner, item), so it never changes and does not
    depend on order. Only consenting learners' vocabulary is split, and only when the
    study is switched on (EVAL_SCHEDULER_SPLIT > 0)."""
    split = settings.EVAL_SCHEDULER_SPLIT
    if split <= 0 or not profile.retention_study or item.kind != Item.Kind.VOCAB:
        return Card.Scheduler.FSRS
    digest = hashlib.sha256(f"{profile.user_id}:{item.pk}".encode()).digest()
    share = int.from_bytes(digest[:8], "big") / 2**64
    return Card.Scheduler.LEITNER if share < split else Card.Scheduler.FSRS


def leitner_next(box: int | None, rating: int, now: datetime) -> tuple[int, datetime]:
    """Classic Leitner: forgotten → box 1 (seen again shortly); hard → same box;
    good → next box; easy → two boxes up. Box n waits 1, 2, 4, 8 or 16 days."""
    box = box or 0
    if rating == fsrs.Rating.Again:
        return 1, now + LEITNER_RELEARN
    if rating == fsrs.Rating.Hard:
        box = max(box, 1)
    elif rating == fsrs.Rating.Good:
        box = min(box + 1, 5)
    else:
        box = min(box + 2, 5)
    return box, now + timedelta(days=LEITNER_DAYS[box])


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


def introduce_new_cards(
    profile: Profile, now: datetime | None = None, tz=None, extra: int = 0
) -> int:
    """Create today's new cards for the learner's level, up to the deck's daily limit.

    "Today" is the learner's local day (``tz``; UTC if unknown). ``extra`` adds cards beyond
    the limit (custom study, FR-FSRS-11). Returns the number of cards created. Learners who
    have not chosen a level (onboarding not finished) get none.
    """
    from core import languages

    from .decks import UTC, deck_for, local_day_start

    if not profile.level:
        return 0
    now = now or timezone.now()
    deck = deck_for(profile)
    # Cards the learner wrote or made from their own mistakes (FR-FSRS-06, FR-FSRS-15) don't use
    # up new-word slots.
    created_today = (
        Card.objects.filter(
            user=profile,
            created_at__gte=local_day_start(now, tz or UTC),
            item__level__in=languages.levels_of(profile.target_language),
        )
        .exclude(item__added_by__isnull=False)
        .count()
    )
    allowance = (deck.new_per_day if deck.pk else settings.FSRS_NEW_CARDS_PER_DAY) - created_today
    allowance = max(allowance, 0) + extra
    if allowance <= 0:
        return 0
    # Kana cards come only from completed kana lessons (FR-CONT-03, learning/kana_lessons.py),
    # so a learner is never asked to recall a kana they have not been taught.
    # The learner's own imported deck (FR-FSRS-12) comes first, then the course words.
    owned = Item.objects.filter(
        added_by=profile,
        key__startswith="import:",
        level__in=languages.levels_of(profile.target_language),
    )
    course = Item.objects.filter(added_by__isnull=True, level=profile.level)
    order = ("?",) if deck.new_order == "random" else ("sequence", "id")
    items = []
    for source in (owned, course):
        if len(items) >= allowance:
            break
        items += list(
            source.exclude(kind__in=not_course_kinds())  # kana via lessons; AR words on demand
            .exclude(cards__user=profile)
            .order_by(*order)[: allowance - len(items)]
        )
    new_cards = [
        Card(
            user=profile,
            item=item,
            state=Card.State.LEARNING,
            step=0,
            due=now,
            scheduler=study_arm(profile, item),
            tags=list(item.content.get("tags", [])),
        )
        for item in items
    ]
    # ignore_conflicts: a concurrent request may already have created the card.
    Card.objects.bulk_create(new_cards, ignore_conflicts=True)
    from .templates import add_extra_cards

    add_extra_cards(
        profile, items, now
    )  # reverse / listening / cloze, if the deck asks (FR-FSRS-13)
    return len(new_cards)


def apply_rating(
    *,
    user_id: UUID,
    card_id: int,
    rating: int,
    duration_ms: int | None = None,
    now: datetime | None = None,
    client_review_id: UUID | None = None,
    source: str = ReviewLog.Source.REVIEW,
) -> tuple[Card, ReviewLog]:
    """Rate one of the learner's cards and log it, in a single transaction (FR-FSRS-02).

    Raises Card.DoesNotExist if the card does not belong to ``user_id``. If
    ``client_review_id`` was already applied, the earlier result is returned
    and nothing changes (offline sync may resend a rating, FR-FSRS-05). ``source`` records
    where the rating came from (a review session, or the camera AR hunt, FR-AR-02).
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
            .select_related("user", "item")
            .get(pk=card_id, user_id=user_id)
        )
        if card.last_review and now < card.last_review:
            now = card.last_review  # an offline rating older than a newer review elsewhere
        from core import languages

        from .decks import deck_for, scheduler_from

        deck = deck_for(card.user, languages.language_of_level(card.item.level))
        scheduler = scheduler_from(card.user, deck, settings.FSRS_ENABLE_FUZZING)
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
        version_used = SCHEDULER_VERSION
        if card.scheduler == Card.Scheduler.LEITNER:
            # Same FSRS memory estimate (for predictions), but Leitner sets the date.
            card.leitner_box, card.due = leitner_next(card.leitner_box, rating, now)
            version_used = f"{LEITNER_VERSION}+{SCHEDULER_VERSION}"[:40]
        # FR-FSRS-10: a card forgotten again and again is a leech; Anki suspends it so it stops
        # costing reviews, and the learner can rewrite or relearn it.
        card.became_leech = False
        if state_before == Card.State.REVIEW and rating == fsrs.Rating.Again:
            card.lapses += 1
            if deck.leech_threshold and card.lapses >= deck.leech_threshold and not card.suspended:
                card.suspended = True
                card.tags = sorted({*(card.tags or []), "leech"})
                card.became_leech = True
        card.buried_until = None
        card.save(
            update_fields=[
                "state", "step", "stability", "difficulty", "due", "last_review", "leitner_box",
                "lapses", "suspended", "tags", "buried_until",
            ]
        )  # fmt: skip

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
            scheduler_version=version_used,
            scheduler=card.scheduler,
            client_review_id=client_review_id,
            source=source,
        )
    return card, log
