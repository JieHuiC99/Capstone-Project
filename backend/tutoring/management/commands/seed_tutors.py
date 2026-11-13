"""Six clearly fictional demo tutor profiles for the prototype directory (FR-TUTOR-03).

They belong to placeholder profiles that no one can sign in to. Every one is marked
``is_demo`` and shown with a "Demo profile" badge. Idempotent.
"""

import uuid
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from accounts.models import Profile
from tutoring.models import TutorProfile

DEMO = [
    (
        "Demo tutor Aiko",
        ["ja"],
        ["N5", "N4"],
        "60",
        "Conversation and JLPT N5–N4 grammar, explained in English.",
        "Weekday evenings",
    ),
    (
        "Demo tutor Kenji",
        ["ja", "en"],
        ["N5"],
        "45",
        "Beginner Japanese and kana for complete beginners.",
        "Weekends",
    ),
    (
        "Demo tutor Min-ji",
        ["ko"],
        ["K1", "K2"],
        "55",
        "TOPIK I preparation and everyday Korean.",
        "Mon, Wed, Fri",
    ),
    ("Demo tutor Wei", ["zh"], ["H1", "H2"], "50", "HSK 1–2, pinyin and tones.", "Evenings"),
    (
        "Demo tutor Sarah",
        ["en"],
        ["A1", "A2"],
        "40",
        "Friendly English conversation for beginners.",
        "Mornings",
    ),
    (
        "Demo tutor Daniel",
        ["en", "zh"],
        ["A2", "H1"],
        "65",
        "English for exams; basic Mandarin.",
        "Flexible",
    ),
]
NAMESPACE = uuid.UUID("6f6c6f74-6c00-4000-8000-000000000000")  # stable ids for the demo


class Command(BaseCommand):
    help = "Create the demo tutor profiles (fictional, marked as demo)."

    def handle(self, *args, **options):
        with transaction.atomic():
            for name, langs, levels, rate, bio, availability in DEMO:
                user_id = uuid.uuid5(NAMESPACE, name)
                owner, _ = Profile.objects.get_or_create(
                    user_id=user_id, defaults={"display_name": name, "role": Profile.Role.TUTOR}
                )
                TutorProfile.objects.update_or_create(
                    user=owner,
                    defaults={
                        "display_name": name,
                        "languages": langs,
                        "levels": levels,
                        "rate_myr": Decimal(rate),
                        "bio": bio,
                        "availability": availability,
                        "is_demo": True,
                    },
                )
        self.stdout.write(self.style.SUCCESS(f"{len(DEMO)} demo tutors ready."))
