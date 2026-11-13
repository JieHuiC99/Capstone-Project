"""Extra card types for a word (FR-FSRS-13, ADR-013): reverse (meaning to word), listening
(audio first) and cloze (the word blanked out of its sentence). The learner turns them on per
language in the deck options; each is its own FSRS card, scheduled independently, as in Anki."""

from django.utils import timezone

from accounts.models import Profile

from .decks import deck_for
from .models import Card, Item


def templates_for(item: Item, wanted: list[str]) -> list[str]:
    """The extra templates that make sense for this note."""
    if item.kind != Item.Kind.VOCAB:
        return []
    out = []
    for template in wanted:
        if template == Card.Template.CLOZE and not item.content.get("sentence"):
            continue  # a cloze needs a context sentence (mined words have one)
        out.append(template)
    return out


def add_extra_cards(
    profile: Profile, items: list[Item], now=None, wanted: list[str] | None = None
) -> int:
    now = now or timezone.now()
    if wanted is None:
        wanted = list(deck_for(profile).card_types or [])
    cards = [
        Card(
            user=profile, item=item, template=template, state=Card.State.LEARNING, step=0,
            due=now, tags=list(item.content.get("tags", [])),
        )
        for item in items
        for template in templates_for(item, wanted)
    ]  # fmt: skip
    Card.objects.bulk_create(cards, ignore_conflicts=True)
    return len(cards)
