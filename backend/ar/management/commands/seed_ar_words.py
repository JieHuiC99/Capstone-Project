"""Load the camera-AR "Around me" words (FR-AR-01/04, ADR-017). Idempotent.

For every language in ``content/ar_words.txt``, each concept's word becomes an item of kind
``object`` at the language's first level, unless the word is already in the course vocabulary
(then the course item is used and nothing is created). Such items never enter the daily
new-card queue or the coverage figures; a learner adds them from the camera.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from ar import mapping
from core import languages
from core.languages import content
from learning.models import Item


class Command(BaseCommand):
    help = "Load the camera-AR 'Around me' words for every language. Idempotent."

    def handle(self, *args, **options):
        concepts = content.concepts()
        for code, words in content.ar_words().items():
            level = languages.levels_of(code)[0]
            created = updated = course = 0
            with transaction.atomic():
                for position, (concept, word) in enumerate(words.items()):
                    key, in_course = mapping.word_key(code, word)
                    if in_course:
                        course += 1
                        continue
                    _, was_created = Item.objects.update_or_create(
                        kind=Item.Kind.OBJECT,
                        level=level,
                        key=key,
                        added_by=None,
                        defaults={
                            "content": {
                                "expression": word["expression"],
                                "reading": word["reading"],
                                "meaning": word["meaning"],
                                "english": concepts[concept]["en"],
                                "concept": concept,
                            },
                            "sequence": position,
                            "source": mapping.AROUND_ME_SOURCE,
                            "licence": mapping.AROUND_ME_LICENCE,
                        },
                    )
                    created += was_created
                    updated += not was_created
            self.stdout.write(
                f"{code}: {created} created, {updated} updated, {course} already in the course."
            )
