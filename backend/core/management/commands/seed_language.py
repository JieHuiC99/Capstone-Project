"""Load one language pack's content folder (ADR-011, FR-LANG-01). Idempotent.

    python manage.py seed_language ko

Loads vocabulary, alphabet letters, practice sentences and roleplay scripts from
``content/<code>/``. Mock-test questions and alphabet lessons are read straight from the
folder at run time, so they need no seeding.
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core import languages
from core.languages import content
from dialogue.models import Scenario
from dialogue.roleplay import ScriptError, validate_script
from learning.models import Item
from voice.models import PracticeSentence


class Command(BaseCommand):
    help = "Load one extra language pack: vocabulary, alphabet, sentences, roleplay."

    def add_arguments(self, parser):
        parser.add_argument("code", help="language code, e.g. ko")

    def handle(self, *args, code: str, **options):
        if code == languages.DEFAULT:
            raise CommandError("Japanese has its own seed commands (seed_n5, seed_kana, ...).")
        if not languages.is_available(code) or code not in content.codes():
            raise CommandError(f"No language pack with content for {code!r}.")
        levels = set(languages.levels_of(code))
        with transaction.atomic():
            words = self._vocabulary(code, levels)
            letters = self._alphabet(code, levels)
            sentences = self._sentences(code, levels)
            scripts = self._scenarios(code, levels)
        self.stdout.write(
            self.style.SUCCESS(
                f"{code}: {words} words, {letters} letters, {sentences} sentences, "
                f"{scripts} roleplay script(s)."
            )
        )

    def _vocabulary(self, code, levels) -> int:
        meta = content.meta(code)
        rows = content.vocabulary(code)
        for position, row in enumerate(rows):
            if row["level"] not in levels:
                raise CommandError(f"vocab.csv row {position + 2}: unknown level {row['level']!r}")
            Item.objects.update_or_create(
                kind=Item.Kind.VOCAB,
                level=row["level"],
                key=f"{row['expression']}|{row['reading']}",
                added_by=None,  # never touch a learner's own items (FR-CHAT-03)
                defaults={
                    "content": {
                        "expression": row["expression"],
                        "reading": row["reading"],
                        "meaning": row["meaning"],
                        "pos": row.get("pos", ""),
                    },
                    "sequence": position,
                    "source": meta["source"],
                    "licence": meta["licence"],
                },
            )
        return len(rows)

    def _alphabet(self, code, levels) -> int:
        data = content.alphabet(code)
        if not data:
            return 0
        first_level = languages.levels_of(code)[0]
        for letter in data["kana"]:
            Item.objects.update_or_create(
                kind=Item.Kind.KANA,
                level=first_level,
                key=f"kana:{letter['script']}:{letter['char']}",
                added_by=None,
                defaults={
                    "content": {
                        "expression": letter["char"],
                        "reading": letter["romaji"],
                        "meaning": f"{letter['script']} '{letter['romaji']}'",
                        **letter,
                    },
                    "sequence": letter["order"],
                    "source": data["source"],
                    "licence": data["licence"],
                },
            )
        return len(data["kana"])

    def _sentences(self, code, levels) -> int:
        data = content.sentences(code)
        if not data:
            return 0
        for position, row in enumerate(data["sentences"]):
            if row["level"] not in levels:
                raise CommandError(f"sentences.json: unknown level {row['level']!r}")
            PracticeSentence.objects.update_or_create(
                level=row["level"],
                text=row["text"],
                defaults={
                    "meaning": row["meaning"],
                    "sequence": position,
                    "source": data["source"],
                    "licence": data["licence"],
                },
            )
        return len(data["sentences"])

    def _scenarios(self, code, levels) -> int:
        scripts = content.scenarios(code)
        for script in scripts:
            try:
                validate_script(script)
            except ScriptError as exc:
                raise CommandError(f"{script.get('slug')}: {exc}") from exc
            if script["level"] not in levels:
                raise CommandError(f"{script['slug']}: unknown level {script['level']!r}")
            existing = Scenario.objects.filter(slug=script["slug"]).first()
            if existing and existing.version == script["version"] and existing.script != script:
                raise CommandError(
                    f"{script['slug']} changed but its version is still {script['version']}; "
                    "raise the version so results stay traceable."
                )
            Scenario.objects.update_or_create(
                slug=script["slug"],
                defaults={
                    "title": script["title"],
                    "level": script["level"],
                    "script": script,
                    "version": script["version"],
                },
            )
        return len(scripts)
