"""Load the voice-practice reference sentences (FR-VOICE-03). Idempotent."""

import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from voice.models import PracticeSentence

DATA = Path(__file__).resolve().parents[2] / "data" / "practice_sentences.json"


class Command(BaseCommand):
    help = "Load the voice-practice reference sentences."

    def handle(self, *args, **options):
        data = json.loads(DATA.read_text(encoding="utf-8"))
        created = 0
        with transaction.atomic():
            for position, row in enumerate(data["sentences"]):
                _, was_created = PracticeSentence.objects.update_or_create(
                    level=row["level"],
                    text=row["text"],
                    defaults={
                        "meaning": row["meaning"],
                        "sequence": position,
                        "source": data["source"],
                        "licence": data["licence"],
                    },
                )
                created += was_created
        total = len(data["sentences"])
        self.stdout.write(
            self.style.SUCCESS(f"Practice sentences: {created} created, {total} total.")
        )
