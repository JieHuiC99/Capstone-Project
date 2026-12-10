"""dialogue 0003 hides the directions roleplay on a database that already has it (FR-RP-01).

The hosted database is seeded once, so the migration (not the seed) must do the hiding.
"""

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

BEFORE = [("dialogue", "0002_target_language")]
AFTER = [("dialogue", "0003_scenario_published")]


def migrate(targets):
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(targets)
    return executor.loader.project_state(targets).apps


@pytest.mark.django_db(transaction=True)
def test_FR_RP_01_migration_hides_directions_and_keeps_the_others():
    old = migrate(BEFORE).get_model("dialogue", "Scenario")
    for slug in ("asking-directions", "cafe-order"):
        old.objects.create(slug=slug, title=slug, level="N5", script={}, version=1)

    new = migrate(AFTER).get_model("dialogue", "Scenario")
    assert dict(new.objects.values_list("slug", "published")) == {
        "asking-directions": False,
        "cafe-order": True,
    }

    back = migrate(BEFORE).get_model("dialogue", "Scenario")
    assert back.objects.count() == 2  # reversible, and the rows survive
    migrate(AFTER)
