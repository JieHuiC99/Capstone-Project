"""Load the human-authored roleplay scenarios (FR-RP-01).

Each script in dialogue/data/scenarios/ is validated before loading. Changing a
script without raising its ``version`` is refused, so every stored conversation
stays traceable to the exact script it used.
"""

import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from dialogue.models import Scenario
from dialogue.roleplay import ScriptError, validate_script

DATA = Path(__file__).resolve().parents[2] / "data" / "scenarios"


class Command(BaseCommand):
    help = "Validate and load the roleplay scenario scripts."

    def handle(self, *args, **options):
        files = sorted(DATA.glob("*.json"))
        if not files:
            raise CommandError(f"No scenario scripts found in {DATA}")
        with transaction.atomic():
            for path in files:
                script = json.loads(path.read_text(encoding="utf-8"))
                # Listing is not part of the script, so hiding one needs no version bump.
                published = script.pop("published", True)
                try:
                    validate_script(script)
                except ScriptError as exc:
                    raise CommandError(f"{path.name}: {exc}") from exc
                existing = Scenario.objects.filter(slug=script["slug"]).first()
                if existing and existing.version == script["version"] and existing.script != script:
                    raise CommandError(
                        f"{path.name} changed but its version is still {script['version']}; "
                        "raise the version so results stay traceable."
                    )
                _, created = Scenario.objects.update_or_create(
                    slug=script["slug"],
                    defaults={
                        "title": script["title"],
                        "level": script["level"],
                        "script": script,
                        "version": script["version"],
                        "published": published,
                    },
                )
                verb = ("created" if created else "up to date") + ("" if published else ", hidden")
                self.stdout.write(f"{script['slug']} v{script['version']}: {verb}")
        self.stdout.write(self.style.SUCCESS(f"{len(files)} scenario(s) loaded."))
