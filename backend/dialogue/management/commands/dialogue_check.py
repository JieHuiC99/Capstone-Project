"""Live check that Django can reach the local dialogue model (ADR-003).

Usage: python manage.py dialogue_check ["learner message"]
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from dialogue.llm import DialogueUnavailable, model_for
from dialogue.prompts import chat_system_prompt
from dialogue.replies import generate_reply


class Command(BaseCommand):
    help = "Send one message to the configured dialogue model and print the reply and latency."

    def add_arguments(self, parser):
        parser.add_argument("message", nargs="?", default="こんにちは。週末に映画を見ました。")
        parser.add_argument("--level", default="N5", help="JLPT level to check against")

    def handle(self, *args, message, level, **options):
        self.stdout.write(f"Client: {settings.DIALOGUE_CLIENT}  model: {model_for('ja')}")
        try:
            reply = generate_reply(
                chat_system_prompt(level), [{"role": "user", "content": message}], level=level
            )
        except DialogueUnavailable as exc:
            raise CommandError(
                f"Dialogue model unreachable at {settings.OLLAMA_URL}: {exc}. Is Ollama running?"
            ) from exc
        self.stdout.write(f"Learner: {message}")
        self.stdout.write(f"Reply:   {reply.text}")
        self.stdout.write(
            f"Latency: {reply.latency_ms} ms  filter: {reply.filter}  model: {reply.model}"
        )
        self.stdout.write(
            f"Level:   {reply.level} {reply.level_check}  retries: {reply.level_retries}  "
            f"out of level: {[i['surface'] for i in reply.out_of_level]}"
        )
