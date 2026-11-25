"""Delete live rooms older than LIVE_RETENTION_DAYS and end rooms whose code expired.

NFR-PRIV-03: transcripts are kept for a limited time only. Run it like purge_reply_audio,
for example from demo.ps1 or a scheduled task.
"""

from django.core.management.base import BaseCommand

from live.services import purge


class Command(BaseCommand):
    help = "Delete live rooms past the retention period (NFR-PRIV-03)."

    def handle(self, *args, **options):
        result = purge()
        self.stdout.write(
            f"Ended {result['expired']} expired waiting rooms; "
            f"deleted {result['deleted_rows']} rows from old rooms."
        )
