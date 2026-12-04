"""Tag existing "Fix the sentence" cards made from learner mistakes (FR-FSRS-06)."""

from django.db import migrations

SOURCE = "Learner's own mistake (FR-FSRS-06)"
TAG = "mistake"


def tag_mistake_cards(apps, schema_editor):
    Card = apps.get_model("learning", "Card")
    for card in Card.objects.filter(item__source=SOURCE).iterator():
        tags = list(card.tags or [])
        if TAG not in tags:
            card.tags = [*tags, TAG]
            card.save(update_fields=["tags"])


class Migration(migrations.Migration):
    dependencies = [("learning", "0013_reviewlog_live_world_sources")]

    operations = [migrations.RunPython(tag_mistake_cards, migrations.RunPython.noop)]
