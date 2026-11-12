"""Memory-aware conversation (FR-CHAT-05, Could, DRAFT; ADR-010).

Before each free-chat reply, the partner is asked to reuse up to five words the
learner is about to forget, so conversation doubles as retrieval practice in
context. "About to forget" comes from FSRS itself: the cards with the lowest
current retrievability, plus any due within two days. Which targets the reply
actually used is recorded with the reply, so compliance and any effect on later
recall can be measured (``eval/target_words.py``).
"""

from datetime import datetime, timedelta

from django.utils import timezone

from accounts.models import Profile
from core import languages

from .models import Card, Item
from .scheduling import scheduler_for, to_fsrs

MAX_TARGETS = 5
DUE_SOON = timedelta(days=2)


def target_words(profile: Profile, now: datetime | None = None) -> list[str]:
    """The learner's weakest studied words in the current language, weakest first."""
    now = now or timezone.now()
    cards = Card.objects.filter(
        user=profile,
        item__kind=Item.Kind.VOCAB,
        item__level__in=languages.levels_of(profile.target_language),
        last_review__isnull=False,
    ).select_related("item")
    scheduler = scheduler_for(profile)
    ranked = []
    for card in cards:
        recall = scheduler.get_card_retrievability(to_fsrs(card), now)
        due_soon = card.due <= now + DUE_SOON
        if recall < profile.desired_retention or due_soon:
            ranked.append((recall, card.item.content.get("expression", "")))
    ranked.sort()
    out = []
    for _, word in ranked:
        if word and word not in out:
            out.append(word)
        if len(out) == MAX_TARGETS:
            break
    return out


def used_targets(
    reply: str, targets: list[str], readings: dict[str, str] | None = None
) -> list[str]:
    """Targets that appear in the reply (by spelling, or by reading for kana spellings)."""
    readings = readings or {}
    return [t for t in targets if t in reply or (readings.get(t) and readings[t] in reply)]


def readings_for(profile: Profile, targets: list[str]) -> dict[str, str]:
    items = Item.objects.filter(
        cards__user=profile, kind=Item.Kind.VOCAB, content__expression__in=targets
    ).values_list("content__expression", "content__reading")
    return {expression: reading for expression, reading in items if reading}
