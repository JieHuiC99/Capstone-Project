"""Per-language study options and Anki-style queue rules (FR-FSRS-07/08/10, ADR-013).

* ``deck_for`` returns the learner's options for a language (unsaved defaults if none).
* ``preview`` shows when each rating would bring a card back, using the same FSRS scheduler
  without fuzzing (so the labels on the buttons are exact, not random).
* Day boundaries follow the learner's own time zone, like Anki's "next day starts at".
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import fsrs

from accounts.models import Profile
from core import languages

from .models import Card, DeckSettings

UTC = ZoneInfo("UTC")
LIMITS = {
    "new_per_day": (0, 500),
    "max_reviews_per_day": (0, 9999),
    "maximum_interval_days": (1, 36500),
    "leech_threshold": (0, 99),
}
MAX_STEPS = 6  # learning or relearning steps
MAX_STEP_MINUTES = 60 * 24 * 7


def parse_tz(value: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(value or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return UTC


def local_day_start(now: datetime, tz: ZoneInfo) -> datetime:
    """Midnight of the learner's current local day, as an aware datetime."""
    local = now.astimezone(tz)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


def deck_for(profile: Profile, language: str | None = None) -> DeckSettings:
    language = language or profile.target_language
    deck = DeckSettings.objects.filter(user=profile, language=language).first()
    return deck or DeckSettings(user=profile, language=language)


def language_of_card(card: Card) -> str:
    return languages.language_of_level(card.item.level)


def scheduler_from(profile: Profile, deck: DeckSettings | None, fuzzing: bool) -> fsrs.Scheduler:
    """An FSRS scheduler with the deck's steps, maximum interval and desired retention."""
    kwargs = {
        "desired_retention": (deck.desired_retention if deck and deck.desired_retention else None)
        or profile.desired_retention,
        "enable_fuzzing": fuzzing,
    }
    if deck is not None:
        if deck.learning_steps:
            kwargs["learning_steps"] = tuple(timedelta(minutes=m) for m in deck.learning_steps)
        if deck.relearning_steps:
            kwargs["relearning_steps"] = tuple(timedelta(minutes=m) for m in deck.relearning_steps)
        kwargs["maximum_interval"] = deck.maximum_interval_days
    return fsrs.Scheduler(**kwargs)


def preview(card: Card, scheduler: fsrs.Scheduler, now: datetime) -> dict[int, str]:
    """When each rating (1 Again .. 4 Easy) would make this card due next (FR-FSRS-08)."""
    from .scheduling import leitner_next, to_fsrs

    out = {}
    for rating in (1, 2, 3, 4):
        if card.scheduler == Card.Scheduler.LEITNER:
            _, due = leitner_next(card.leitner_box, rating, now)
        else:
            after, _ = scheduler.review_card(to_fsrs(card), fsrs.Rating(rating), now)
            due = after.due
        out[rating] = due.isoformat()
    return out


def clean_steps(value) -> list[int]:
    if not isinstance(value, list) or len(value) > MAX_STEPS:
        raise ValueError(f"Give at most {MAX_STEPS} steps, in minutes.")
    steps = []
    for minutes in value:
        if not isinstance(minutes, int) or not 1 <= minutes <= MAX_STEP_MINUTES:
            raise ValueError("Each step is a whole number of minutes, up to 7 days.")
        steps.append(minutes)
    return steps
