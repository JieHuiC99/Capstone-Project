"""Which word the camera shows for each object, per language (FR-AR-01, FR-AR-04; ADR-016/017).

Everything goes through one concept table (``content/concepts.json``, about 150 everyday objects):

* the detector's COCO-80 classes are concepts with a ``coco`` index;
* "What's this?" (CLIP) ranks the same concepts.

Each concept has one authored word per language (``content/ar_words.txt``). If that word is in the
course vocabulary, the course item is used, so exam words always win. Otherwise the word is an
"Around me" item (kind ``object``) loaded by ``manage.py seed_ar_words``; such items never enter
the new-card queue, coverage or the planner. People are labelled only generically (person / 人),
never identified (developer's decision, 23 Nov).
"""

from core import languages
from core.languages import content
from learning.models import Item

AROUND_ME_SOURCE = "Lotl camera AR word list (content/ar_words.txt), authored 23 Nov 2026"
AROUND_ME_LICENCE = "Project-authored; same licence as the repository"


def word_key(code: str, word: dict) -> tuple[str, bool]:
    """(item key, is_course_word) for an authored AR word."""
    row = content.course_words(code).get(word["expression"])
    if row is not None:
        return f"{row['expression']}|{row['reading']}", True
    return f"{word['expression']}|{word['reading']}", False


def concept_keys(code: str) -> dict[str, str]:
    """{concept_id: item key} for every concept that has a word in this language."""
    words = content.ar_words().get(code, {})
    return {concept: word_key(code, word)[0] for concept, word in words.items()}


def items_by_concept(code: str) -> dict[str, Item]:
    """{concept_id: Item}: the course item where the course has the word, else the Around-me item.

    Concepts whose item is not seeded yet are left out.
    """
    keys = concept_keys(code)
    if not keys:
        return {}
    found: dict[str, Item] = {}
    bank = Item.objects.filter(
        added_by__isnull=True,
        kind__in=[Item.Kind.VOCAB, Item.Kind.OBJECT],
        key__in=set(keys.values()),
        level__in=languages.levels_of(code),
    ).order_by("level", "sequence", "pk")
    for item in bank:
        if item.key not in found or (
            found[item.key].kind == Item.Kind.OBJECT and item.kind == Item.Kind.VOCAB
        ):
            found[item.key] = item
    return {concept: found[key] for concept, key in keys.items() if key in found}


def coco_concepts() -> dict[int, str]:
    """{COCO-80 class index: concept id}."""
    return {c["coco"]: c["id"] for c in content.concepts().values() if "coco" in c}


def items_by_class(code: str) -> dict[int, Item]:
    """{COCO-80 class index: Item} for the detector's classes (FR-AR-01)."""
    by_concept = items_by_concept(code)
    return {
        index: by_concept[concept]
        for index, concept in coco_concepts().items()
        if concept in by_concept
    }


def concepts_of(code: str, item: Item) -> set[str]:
    """Concepts that show this item (e.g. 時計 for both clock and watch)."""
    return {concept for concept, key in concept_keys(code).items() if key == item.key}


def english(concept: str) -> str:
    return content.concepts()[concept]["en"]


def is_loose(code: str, concept: str) -> bool:
    return bool(content.ar_words().get(code, {}).get(concept, {}).get("loose"))
