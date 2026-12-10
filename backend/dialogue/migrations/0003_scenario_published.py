"""Unpublish the 2D "asking for directions" roleplay (Phase 4).

Adds ``scenarios.published`` (default true, so every other scenario stays listed) and hides
``asking-directions``: its row is kept because past conversations reference it (PROTECT). The
hosted database only re-seeds when it is empty, so the data change has to live here.
"""

from django.db import migrations, models

HIDDEN = ["asking-directions"]


def hide(apps, schema_editor):
    Scenario = apps.get_model("dialogue", "Scenario")
    Scenario.objects.filter(slug__in=HIDDEN).update(published=False)


def show(apps, schema_editor):
    Scenario = apps.get_model("dialogue", "Scenario")
    Scenario.objects.filter(slug__in=HIDDEN).update(published=True)


class Migration(migrations.Migration):
    dependencies = [
        ("dialogue", "0002_target_language"),
    ]

    operations = [
        migrations.AddField(
            model_name="scenario",
            name="published",
            field=models.BooleanField(default=True),
        ),
        migrations.RunPython(hide, show),
    ]
