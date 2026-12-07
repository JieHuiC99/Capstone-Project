"""Give a demo account realistic history, so Progress isn't empty in a demonstration.

Replays about two weeks of flashcard reviews through the real FSRS code (with past
dates) and adds one marked mock test. Ratings are random but plausible (mostly
Good, some Again), seeded for repeatability.

Safety: runs only against a local SQLite database, so demo data can never reach
the Supabase database or the evaluation results (eval/ reads the real database).

Usage:  python manage.py seed_demo --latest           (the most recently created account)
        python manage.py seed_demo --user <uuid>
"""

import random
from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.utils import timezone

from accounts.models import Profile
from cert import mock_tests
from cert.models import CertAttempt
from learning.models import Card, Item, ReviewLog
from learning.scheduling import apply_rating

DAYS = 14
NEW_PER_DAY = 6
# Again, Hard, Good, Easy: a learner who mostly remembers.
RATING_WEIGHTS = [0.12, 0.13, 0.65, 0.10]


class Command(BaseCommand):
    help = "Add realistic review history and a mock test to a demo account (SQLite only)."

    def add_arguments(self, parser):
        who = parser.add_mutually_exclusive_group(required=True)
        who.add_argument("--user", help="Supabase user id (UUID) of the demo account")
        who.add_argument("--latest", action="store_true", help="the newest account")
        parser.add_argument("--seed", type=int, default=7)

    def handle(self, *args, user=None, latest=False, seed=7, **options):
        if connection.vendor != "sqlite":
            raise CommandError("seed_demo only runs on a local SQLite database.")
        profile = (
            Profile.objects.order_by("-created_at").first()
            if latest
            else Profile.objects.filter(user_id=user).first()
        )
        if profile is None:
            raise CommandError("No such account yet: sign up in the app first.")
        if not profile.level:
            profile.level = Profile.Level.N5
            profile.save(update_fields=["level"])
        if not Item.objects.filter(
            level=profile.level, added_by__isnull=True, kind=Item.Kind.VOCAB
        ).exists():
            call_command("seed_n5")
            call_command("seed_n4")
        if ReviewLog.objects.filter(user=profile).exists():
            raise CommandError("This account already has reviews; use a fresh demo account.")

        rng = random.Random(seed)
        now = timezone.now()
        items = list(
            Item.objects.filter(
                level=profile.level, added_by__isnull=True, kind=Item.Kind.VOCAB
            ).order_by("sequence")
        )
        reviews = 0
        for day in range(DAYS, 0, -1):
            moment = (now - timedelta(days=day)).replace(hour=19, minute=0, second=0, microsecond=0)
            start = (DAYS - day) * NEW_PER_DAY
            for item in items[start : start + NEW_PER_DAY]:
                Card.objects.get_or_create(
                    user=profile, item=item, defaults={"step": 0, "due": moment}
                )
            due = Card.objects.filter(user=profile, due__lte=moment).order_by("due")
            for offset, card in enumerate(due):
                at = moment + timedelta(seconds=40 * offset)
                rating = rng.choices([1, 2, 3, 4], weights=RATING_WEIGHTS)[0]
                apply_rating(
                    user_id=profile.pk,
                    card_id=card.pk,
                    rating=rating,
                    duration_ms=rng.randint(2500, 9000),
                    now=at,
                )
                reviews += 1

        questions = mock_tests.build_test(profile.level, seed=seed)
        answers = {
            q["id"]: q["answer"] if rng.random() < 0.7 else (q["answer"] + 1) % len(q["options"])
            for q in questions
            if q["type"] != "free_text"
        }
        result = mock_tests.score(questions, answers)
        CertAttempt.objects.create(
            user=profile,
            level=profile.level,
            questions=questions,
            answers=answers,
            score=result["score"],
            max_score=result["max_score"],
            breakdown=result["breakdown"],
            scorer=f"{mock_tests.SCORER_VERSION}; demo seed",
            submitted_at=now - timedelta(days=2),
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Demo history added: {reviews} reviews over {DAYS} days, "
                f"1 mock test ({result['score']:g}/{result['max_score']:g})."
            )
        )
