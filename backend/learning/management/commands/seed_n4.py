"""Load the JLPT N4 vocabulary as flashcards (FR-CONT-01, 5 Dec 2026). Idempotent and quick.

    python manage.py seed_n4

The words are the 668 N4 entries of ``content/ja/curriculum/N4.json``, the list the level
checker already uses (FR-CHAT-06), so cards and checker never disagree. A learner at N4 gets
new cards from these; N5 words stay N5. Words that are already N5 items are skipped. Existing
rows are left alone, so the hosted server can run it on every start.
"""

import csv
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from core.languages import content
from learning.models import Item

SOURCE = (
    "Jonathan Waller JLPT N4 list (tanos.co.uk) via elzup/jlpt-word-list (src/n4.csv); "
    "retrieved 2026-11-23"
)
LICENCE = "CC BY (original list, to verify); MIT (repository)"
N5_VOCAB = Path(__file__).resolve().parents[2] / "data" / "n5_vocab.csv"
SEQUENCE_BASE = 1_000_000  # after every N5 word (Genki lessons x 10,000)


def load() -> list[dict]:
    path = content.folder("ja") / "curriculum" / "N4.json"
    return json.loads(path.read_text(encoding="utf-8"))["vocabulary"]


class Command(BaseCommand):
    help = "Load the JLPT N4 vocabulary starter set with provenance (FR-CONT-01). Idempotent."

    @transaction.atomic
    def handle(self, *args, **options):
        bank = Item.objects.filter(kind=Item.Kind.VOCAB, added_by__isnull=True)
        n5_words = set(bank.filter(level="N5").values_list("content__expression", flat=True))
        # The N5 list itself too, so an N5 word never becomes an N4 card even if seed_n5 failed.
        with N5_VOCAB.open(encoding="utf-8") as f:
            n5_words |= {row["expression"] for row in csv.DictReader(f)}
        existing = set(bank.filter(level="N4").values_list("key", flat=True))
        new = []
        for position, entry in enumerate(load()):
            expression = entry["expression"][0]
            reading = (entry["reading"] or [expression])[0]  # kana-only words have no reading
            key = f"{expression}|{reading}"
            if key in existing or expression in n5_words:
                continue
            existing.add(key)
            new.append(
                Item(
                    kind=Item.Kind.VOCAB,
                    level="N4",
                    key=key,
                    added_by=None,
                    content={"expression": expression, "reading": reading,
                             "meaning": entry["meaning"]},
                    sequence=SEQUENCE_BASE + position,
                    source=SOURCE,
                    licence=LICENCE,
                )
            )  # fmt: skip
        Item.objects.bulk_create(new)
        self.stdout.write(self.style.SUCCESS(f"N4 items: {len(new)} created."))
