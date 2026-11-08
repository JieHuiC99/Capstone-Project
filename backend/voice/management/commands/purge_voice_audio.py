"""Delete reply audio older than VOICE_REPLY_RETENTION_HOURS (NFR-PRIV-01).

Run daily (e.g. Windows Task Scheduler) or before a demo:
  python manage.py purge_voice_audio
"""

from django.conf import settings
from django.core.management.base import BaseCommand

from voice.services import purge_expired_reply_audio


class Command(BaseCommand):
    help = "Delete synthesised reply audio older than the retention period."

    def handle(self, *args, **options):
        removed = purge_expired_reply_audio()
        hours = settings.VOICE_REPLY_RETENTION_HOURS
        self.stdout.write(f"Removed {removed} reply audio file(s) older than {hours} h.")
