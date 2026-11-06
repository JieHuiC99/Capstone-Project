import csv
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from learning.models import Item

DATA = Path(__file__).resolve().parents[2] / "data" / "n5_vocab.csv"
SOURCE = (
    "Jonathan Waller JLPT N5 list (tanos.co.uk) via jamsinclair/open-anki-jlpt-decks "
    "and elzup/jlpt-word-list; retrieved 2026-10-30"
)
LICENCE = "CC BY (original list, to verify); MIT (repository)"
UNTAGGED_LESSON = 99  # words outside the Genki lessons are introduced after them


class Command(BaseCommand):
    help = "Load the JLPT N5 vocabulary starter set with provenance (FR-CONT-01). Idempotent."

    def handle(self, *args, **options):
        created = updated = 0
        with DATA.open(encoding="utf-8") as f, transaction.atomic():
            for position, row in enumerate(csv.DictReader(f)):
                lesson = int(row["genki_lesson"]) if row["genki_lesson"] else UNTAGGED_LESSON
                _, was_created = Item.objects.update_or_create(
                    kind=Item.Kind.VOCAB,
                    level="N5",
                    key=f"{row['expression']}|{row['reading']}",
                    added_by=None,  # never touch a learner's own items (FR-CHAT-03)
                    defaults={
                        "content": {
                            "expression": row["expression"],
                            "reading": row["reading"],
                            "meaning": row["meaning"],
                        },
                        # Genki lesson order first, then file order within a lesson.
                        "sequence": lesson * 10_000 + position,
                        "source": SOURCE,
                        "licence": LICENCE,
                    },
                )
                created += was_created
                updated += not was_created
        self.stdout.write(self.style.SUCCESS(f"N5 items: {created} created, {updated} updated."))
