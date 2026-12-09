from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

MIN_RETENTION = 0.70
MAX_RETENTION = 0.97


class Profile(models.Model):
    """A learner's settings, keyed by their Supabase Auth user id (ADR-001)."""

    class Level(models.TextChoices):
        # Two-character codes; each belongs to one language (core/languages, ADR-011).
        N5 = "N5", "JLPT N5"
        N4 = "N4", "JLPT N4"
        K1 = "K1", "TOPIK I level 1"
        K2 = "K2", "TOPIK I level 2"
        H1 = "H1", "HSK 1"
        H2 = "H2", "HSK 2"
        A1 = "A1", "CEFR A1"
        A2 = "A2", "CEFR A2"

    class Language(models.TextChoices):
        JAPANESE = "ja", "Japanese"
        KOREAN = "ko", "Korean"
        CHINESE = "zh", "Chinese (Mandarin)"
        ENGLISH = "en", "English"

    class Role(models.TextChoices):
        """FR-TUTOR-01: a learner studies; a tutor follows linked learners (ADR-015)."""

        LEARNER = "learner", "Learner"
        TUTOR = "tutor", "Tutor"

    class Certification(models.TextChoices):
        JLPT = "JLPT", "Japanese-Language Proficiency Test"

    user_id = models.UUIDField(
        primary_key=True,
        editable=False,
        help_text="Supabase Auth user id (the access token's sub claim).",
    )
    display_name = models.CharField(max_length=50, blank=True)
    target_cert = models.CharField(
        max_length=16, choices=Certification.choices, default=Certification.JLPT
    )
    # The language being learnt (ADR-011); cards, chats and stats are per language.
    target_language = models.CharField(
        max_length=2, choices=Language.choices, default=Language.JAPANESE
    )
    # Empty until the learner completes onboarding (FR-AUTH-03); belongs to target_language.
    level = models.CharField(max_length=2, choices=Level.choices, blank=True, default="")
    # FR-LANG-05: every language the learner studies, with the level chosen for it, in the
    # order they were added ({"ja": "N5", "ko": "K1"}). Switching back restores the level.
    levels = models.JSONField(default=dict, blank=True)
    desired_retention = models.FloatField(
        default=0.9,
        validators=[MinValueValidator(MIN_RETENTION), MaxValueValidator(MAX_RETENTION)],
        help_text="Target probability of recall used by the FSRS scheduler.",
    )
    # Interface preferences, stored on the server so they persist across devices.
    show_furigana = models.BooleanField(default=True)  # FR-UI-01
    # FR-CHAT-11: subtitles (a translation) under Lotl's lines in Talk.
    show_translation = models.BooleanField(default=True)
    # FR-UI-01 per course: {"ja": romaji line, "ko": romaja line, "zh": pinyin over characters}.
    # A missing key means the default (off for ja/ko; for zh, the value of show_furigana).
    romanization = models.JSONField(default=dict, blank=True)
    reminder_enabled = models.BooleanField(default=False)  # FR-FSRS-04
    reminder_time = models.TimeField(null=True, blank=True)  # learner's local time
    # NFR-PRIV-01: research consent given in the app (docs/uat/consent-form.md). Only the
    # version and time are kept; the signed paper form stays offline, apart from study data.
    consent_version = models.PositiveSmallIntegerField(null=True, blank=True)
    consented_at = models.DateTimeField(null=True, blank=True)
    retention_study = models.BooleanField(default=False)  # optional consent item 7
    # FR-CONT-02: a complete beginner learns hiragana and katakana first.
    study_kana = models.BooleanField(default=False)
    role = models.CharField(max_length=8, choices=Role.choices, default=Role.LEARNER)
    # FR-FSRS-06: turn the learner's own mistakes into review cards.
    mistakes_to_reviews = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "profiles"
        constraints = [
            models.CheckConstraint(
                condition=Q(desired_retention__gte=MIN_RETENTION)
                & Q(desired_retention__lte=MAX_RETENTION),
                name="profiles_desired_retention_range",
            ),
            models.CheckConstraint(
                condition=Q(level__in=["", "N5", "N4", "K1", "K2", "H1", "H2", "A1", "A2"]),
                name="profiles_level_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"Profile {self.user_id}"


class DeletedAccount(models.Model):
    """Marks a Supabase user id whose account was deleted (FR-PRIV-01).

    Access tokens stay cryptographically valid until they expire, so the
    authentication class rejects any token whose ``sub`` is listed here. Only
    the pseudonymous id and the time are kept; no personal data.
    """

    user_id = models.UUIDField(primary_key=True)
    deleted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "deleted_accounts"

    def __str__(self) -> str:
        return f"Deleted {self.user_id}"
