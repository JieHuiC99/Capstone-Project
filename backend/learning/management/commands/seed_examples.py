"""Put the chosen Tatoeba example sentences on the vocabulary cards (FR-CONT-04). Idempotent.

    python manage.py seed_examples            # every language with content/<code>/examples.json

Reads ``content/<code>/examples.json`` (written by ``build_examples``) and stores each example
in the word's ``Item.content`` as ``example`` / ``example_en`` / ``example_id``. Only the app's
own words are touched, never a learner's items; rows already up to date are skipped, so the
hosted server can run it on every start.
"""

import json

from django.core.management.base import BaseCommand
from django.db import transaction

from core import languages
from core.languages import content
from learning.models import Item

KEYS = ("example", "example_en", "example_id")


def load(code: str) -> dict | None:
    path = content.folder(code) / "examples.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


class Command(BaseCommand):
    help = "Store the Tatoeba example sentences on the app's vocabulary items."

    def handle(self, *args, **options):
        for code in content.codes():
            data = load(code)
            if not data:
                continue
            changed = self.apply(code, data["examples"])
            self.stdout.write(f"{code}: {changed} card(s) updated")

    @transaction.atomic
    def apply(self, code: str, examples: dict[str, dict]) -> int:
        items = Item.objects.filter(
            kind=Item.Kind.VOCAB, added_by__isnull=True, level__in=languages.levels_of(code)
        )
        changed = []
        for item in items:
            example = examples.get(item.key)
            if example is None:
                # A word that lost its example in a rebuild must not keep the old one.
                if any(k in item.content for k in KEYS):
                    item.content = {k: v for k, v in item.content.items() if k not in KEYS}
                    changed.append(item)
                continue
            wanted = {
                "example": example["text"],
                "example_en": example.get("en", ""),
                "example_id": example["id"],
            }
            if all(item.content.get(k) == v for k, v in wanted.items()):
                continue
            item.content = {**item.content, **wanted}
            changed.append(item)
        Item.objects.bulk_update(changed, ["content"], batch_size=500)
        return len(changed)
