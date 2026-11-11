from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

MIN_RETENTION = 0.70
MAX_RETENTION = 0.97


class Profile(models.Model):
    """A learner's settings, keyed by their Supabase Auth user id (ADR-001)."""

    class Level(models.TextChoices):
        N5 = "N5", "JLPT N5"
        N4 = "N4", "JLPT N4"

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
    # Empty until the learner completes onboarding (FR-AUTH-03).
    level = models.CharField(max_length=2, choices=Level.choices, blank=True, default="")
    desired_retention = models.FloatField(
        default=0.9,
        validators=[MinValueValidator(MIN_RETENTION), MaxValueValidator(MAX_RETENTION)],
        help_text="Target probability of recall used by the FSRS scheduler.",
    )
    # Interface preferences, stored on the server so they persist across devices.
    show_furigana = models.BooleanField(default=True)  # FR-UI-01
    reminder_enabled = models.BooleanField(default=False)  # FR-FSRS-04
    reminder_time = models.TimeField(null=True, blank=True)  # learner's local time
    # NFR-PRIV-01: research consent given in the app (docs/uat/consent-form.md). Only the
    # version and time are kept; the signed paper form stays offline, apart from study data.
    consent_version = models.PositiveSmallIntegerField(null=True, blank=True)
    consented_at = models.DateTimeField(null=True, blank=True)
    retention_study = models.BooleanField(default=False)  # optional consent item 7
    # FR-CONT-02: a complete beginner learns hiragana and katakana first.
    study_kana = models.BooleanField(default=False)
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
                condition=Q(level__in=["", "N5", "N4"]),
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
