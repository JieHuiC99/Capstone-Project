"""Turning a word met in conversation or roleplay into a flashcard (FR-CHAT-03, FR-RP-02)."""

import re
from dataclasses import dataclass

from django.db import IntegrityError, transaction
from django.utils import timezone

from accounts.models import Profile
from core import languages

from .models import Card, Item

LEARNER_SOURCE = "Added from a conversation or roleplay (not in the curated list)"
LEARNER_LICENCE = "n/a (learner-added)"
KANA_ONLY = re.compile(r"^[぀-ヿー]+$")


@dataclass(frozen=True)
class AddedWord:
    card: Card
    card_created: bool
    from_bank: bool  # matched curated content rather than a learner-added item


def find_bank_item(expression: str, reading: str, levels: list[str] | None = None) -> Item | None:
    """The curated item for this word, preferring an exact spelling match.

    A kana-only spelling (e.g. わかる for 分かる) matches by reading, but only
    when exactly one curated item has that reading (はし could be 橋 or 箸).
    """
    bank = Item.objects.filter(kind=Item.Kind.VOCAB, added_by__isnull=True)
    if levels is not None:  # only the language being learnt (ADR-011)
        bank = bank.filter(level__in=levels)
    exact = bank.filter(content__expression=expression).order_by("level", "sequence")
    if reading:
        with_reading = exact.filter(content__reading=reading).first()
        if with_reading:
            return with_reading
    match = exact.first()
    if match:
        return match
    kana = reading or (expression if KANA_ONLY.match(expression) else "")
    if kana and KANA_ONLY.match(expression):
        candidates = list(bank.filter(content__reading=kana)[:2])
        if len(candidates) == 1:
            return candidates[0]
    return None


def _learner_item(profile: Profile, expression: str, reading: str, meaning: str) -> Item:
    key = f"{expression}|{reading}"
    item = Item.objects.filter(added_by=profile, kind=Item.Kind.VOCAB, key=key).first()
    if item:
        return item
    try:
        with transaction.atomic():
            return Item.objects.create(
                added_by=profile,
                kind=Item.Kind.VOCAB,
                level=profile.level or languages.levels_of(profile.target_language)[0],
                key=key,
                content={"expression": expression, "reading": reading, "meaning": meaning},
                source=LEARNER_SOURCE,
                licence=LEARNER_LICENCE,
            )
    except IntegrityError:  # created concurrently by another request
        return Item.objects.get(added_by=profile, kind=Item.Kind.VOCAB, key=key)


def card_for_item(profile: Profile, item: Item) -> tuple[Card, bool]:
    """Get or create the learner's card for ``item``; a new card is due now."""
    try:
        with transaction.atomic():
            card, created = Card.objects.get_or_create(
                user=profile,
                item=item,
                template=Card.Template.RECOGNITION,
                defaults={"state": Card.State.LEARNING, "step": 0, "due": timezone.now()},
            )
    except IntegrityError:  # unique (user, item, template) raced
        return Card.objects.get(user=profile, item=item, template=Card.Template.RECOGNITION), False
    if created:
        from .templates import add_extra_cards

        add_extra_cards(profile, [item])
    return card, created


def add_word(profile: Profile, expression: str, reading: str = "", meaning: str = "") -> AddedWord:
    item = find_bank_item(expression, reading, languages.levels_of(profile.target_language))
    from_bank = item is not None
    if item is None:
        item = _learner_item(profile, expression, reading, meaning)
    card, created = card_for_item(profile, item)
    return AddedWord(card=card, card_created=created, from_bank=from_bank)
