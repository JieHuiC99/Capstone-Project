import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from learning.models import Item

DATA = Path(__file__).resolve().parents[2] / "data" / "kana.json"


class Command(BaseCommand):
    help = "Load hiragana and katakana for complete beginners (FR-CONT-02). Idempotent."

    def handle(self, *args, **options):
        data = json.loads(DATA.read_text(encoding="utf-8"))
        created = updated = 0
        with transaction.atomic():
            for kana in data["kana"]:
                _, was_created = Item.objects.update_or_create(
                    kind=Item.Kind.KANA,
                    level="N5",
                    key=f"kana:{kana['script']}:{kana['char']}",
                    added_by=None,
                    defaults={
                        "content": {
                            # expression/reading/meaning keep the review card format shared.
                            "expression": kana["char"],
                            "reading": kana["romaji"],
                            "meaning": f"{kana['script']} '{kana['romaji']}'",
                            **kana,
                        },
                        "sequence": kana["order"],
                        "source": data["source"],
                        "licence": data["licence"],
                    },
                )
                created += was_created
                updated += not was_created
        self.stdout.write(
            f"Kana: {created} created, {updated} updated ({created + updated} total)."
        )
