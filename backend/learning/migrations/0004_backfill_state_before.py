"""Backfill review_logs.state_before from each card's previous log.

A card's first review starts in Learning (state 1, new cards are created in
Learning, ADR-002); every later review starts in the state the previous review
left it in. Rows that already have state_before are left unchanged.
"""

from django.db import migrations

LEARNING = 1


def backfill(apps, schema_editor):
    ReviewLog = apps.get_model("learning", "ReviewLog")
    previous_state = {}
    changed = []
    for log in ReviewLog.objects.order_by("card_id", "reviewed_at", "id").iterator():
        if log.state_before is None:
            log.state_before = previous_state.get(log.card_id, LEARNING)
            changed.append(log)
        previous_state[log.card_id] = log.state_after
    ReviewLog.objects.bulk_update(changed, ["state_before"], batch_size=500)


class Migration(migrations.Migration):
    dependencies = [("learning", "0003_reviewlog_state_before")]

    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
