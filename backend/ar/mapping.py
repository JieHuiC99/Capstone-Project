"""Which detector classes this language can label, and with which vocabulary item (FR-AR-01).

Each pack's ``ar_objects.json`` maps a COCO-80 class index to the key of a curated item
(``expression|reading``). Classes without a mapping are ignored, and class 0 (person) is never
mapped (ethics, ADR-016).
"""

from core import languages
from core.languages import content
from learning.models import Item

PERSON = 0


def item_keys(language: str) -> dict[int, str]:
    return {
        class_id: entry["key"]
        for class_id, entry in content.ar_objects(language).items()
        if class_id != PERSON
    }


def items_by_class(language: str) -> dict[int, Item]:
    """{class_id: curated Item} for the classes whose item is seeded in this language."""
    keys = item_keys(language)
    if not keys:
        return {}
    found: dict[str, Item] = {}
    bank = Item.objects.filter(
        kind=Item.Kind.VOCAB,
        added_by__isnull=True,
        key__in=set(keys.values()),
        level__in=languages.levels_of(language),
    ).order_by("level", "sequence", "pk")
    for item in bank:
        found.setdefault(item.key, item)
    return {class_id: found[key] for class_id, key in keys.items() if key in found}


def classes_of(language: str, item: Item) -> set[int]:
    """Detector classes that show this item (e.g. かばん for both backpack and handbag)."""
    return {c for c, key in item_keys(language).items() if key == item.key}
