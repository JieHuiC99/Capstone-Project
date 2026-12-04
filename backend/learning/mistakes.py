"""Mistakes become reviews (FR-FSRS-06, Could, DRAFT; ADR-010).

What a learner gets wrong while talking, speaking or listening is turned into
spaced-repetition cards, so revision follows their own errors:

* a rule-based grammar error in a chat or roleplay message becomes a
  "Fix the sentence" card (an Item of kind GRAMMAR owned by the learner);
  LLM suggestions are not used, as they can be wrong (L-16);
* a word marked wrong in speaking practice or listening becomes a vocabulary
  card through the same path as tapping a word (``vocab.add_word``).

Both are capped per day so a bad session cannot flood Review, and both can be
switched off in the profile (``mistakes_to_reviews``).
"""

from django.db import IntegrityError, transaction
from django.utils import timezone

from accounts.models import Profile
from core import languages

from .models import Card, Item
from .vocab import add_word, card_for_item

MAX_GRAMMAR_CARDS_PER_DAY = 5
MAX_WORDS_PER_ATTEMPT = 3
SOURCE = "Learner's own mistake (FR-FSRS-06)"
TAG = "mistake"  # lets Browse and Custom study show only these cards
LICENCE = "n/a (learner's own sentence)"


def _level(profile: Profile) -> str:
    return profile.level or languages.levels_of(profile.target_language)[0]


def corrected(text: str, finding: dict) -> str:
    return text[: finding["start"]] + finding["fix"] + text[finding["end"] :]


def grammar_cards_today(profile: Profile) -> int:
    start = timezone.now().replace(hour=0, minute=0, second=0, microsecond=0)
    return Card.objects.filter(
        user=profile, item__kind=Item.Kind.GRAMMAR, created_at__gte=start
    ).count()


def record_grammar_mistakes(profile: Profile, text: str, findings: list[dict]) -> list[Card]:
    """Turn rule-based errors in one learner message into review cards (at most 5 a day)."""
    if not profile.mistakes_to_reviews:
        return []
    created = []
    for finding in findings:
        if finding.get("source") != "rule" or finding.get("severity") != "error":
            continue
        if grammar_cards_today(profile) >= MAX_GRAMMAR_CARDS_PER_DAY:
            break
        key = f"mistake:{finding['rule']}:{text}"[:120]
        content = {
            "expression": text,
            "reading": corrected(text, finding),
            "meaning": finding.get("explain", ""),
            "rule": finding["rule"],
            "category": finding.get("category", ""),
            "span": finding["span"],
            "fix": finding["fix"],
            "start": finding["start"],
            "end": finding["end"],
            "origin": "chat",
        }
        try:
            with transaction.atomic():
                item, _ = Item.objects.get_or_create(
                    added_by=profile,
                    kind=Item.Kind.GRAMMAR,
                    key=key,
                    defaults={
                        "level": _level(profile),
                        "content": content,
                        "source": SOURCE,
                        "licence": LICENCE,
                    },
                )
        except IntegrityError:
            item = Item.objects.get(added_by=profile, kind=Item.Kind.GRAMMAR, key=key)
        card, was_created = card_for_item(profile, item)
        if was_created:
            if TAG not in (card.tags or []):
                card.tags = [*(card.tags or []), TAG]
                card.save(update_fields=["tags"])
            created.append(card)
    return created


def record_missed_words(profile: Profile, words: list[dict], origin: str) -> list[str]:
    """Words marked wrong in speaking or listening become vocabulary cards (max 3 per attempt)."""
    if not profile.mistakes_to_reviews:
        return []
    added = []
    for word in words:
        if word.get("ok", True) or not word.get("surface", "").strip():
            continue
        result = add_word(profile, word["surface"], word.get("reading", ""))
        if result.card_created:
            added.append(word["surface"])
        if len(added) == MAX_WORDS_PER_ATTEMPT:
            break
    return added
