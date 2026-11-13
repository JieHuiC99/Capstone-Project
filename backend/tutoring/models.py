"""Tutors without payments (FR-TUTOR-01..03, ADR-015).

* A learner invites a tutor with a one-time code and chooses what the tutor may see
  (scopes). The learner can change the scopes or revoke the link at any time.
* A tutor can assign a word list; the learner decides whether to add it.
* A directory of tutor profiles (demo profiles are clearly marked) and booking requests.
  There is no payment: the booking flow shows a demo notice and takes no money.
"""

import secrets

from django.db import models

from accounts.models import Profile

DEFAULT_SCOPES = {"progress": True, "weak_points": True, "exam_results": True}
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I


def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))


class TutorLink(models.Model):
    learner = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="tutor_links", db_column="learner_id"
    )
    tutor = models.ForeignKey(
        Profile,
        on_delete=models.CASCADE,
        related_name="learner_links",
        db_column="tutor_id",
        null=True,
        blank=True,
    )
    code = models.CharField(max_length=8, unique=True, default=new_code)
    scopes = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "tutor_links"

    def __str__(self) -> str:
        return f"TutorLink {self.pk}"

    @property
    def active(self) -> bool:
        return self.tutor_id is not None and self.revoked_at is None

    def allows(self, scope: str) -> bool:
        return self.active and bool((self.scopes or {}).get(scope))


class Assignment(models.Model):
    """A word list a tutor suggests; the learner accepts it before any card is made."""

    link = models.ForeignKey(TutorLink, on_delete=models.CASCADE, related_name="assignments")
    title = models.CharField(max_length=80)
    words = models.JSONField()  # [{"expression", "reading", "meaning"}]
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "tutor_assignments"

    def __str__(self) -> str:
        return f"Assignment {self.pk}: {self.title}"


class TutorProfile(models.Model):
    user = models.OneToOneField(
        Profile, on_delete=models.CASCADE, related_name="tutor_profile", db_column="user_id"
    )
    display_name = models.CharField(max_length=60)
    languages = models.JSONField(default=list)  # e.g. ["ja", "en"]
    levels = models.JSONField(default=list)  # e.g. ["N5", "N4"]
    rate_myr = models.DecimalField(max_digits=7, decimal_places=2)  # per hour, display only
    bio = models.CharField(max_length=500, blank=True)
    availability = models.CharField(max_length=200, blank=True)
    is_demo = models.BooleanField(default=False)  # fictional profile for the prototype
    listed = models.BooleanField(default=True)

    class Meta:
        db_table = "tutor_profiles"

    def __str__(self) -> str:
        return self.display_name


class BookingRequest(models.Model):
    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"

    learner = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="bookings", db_column="learner_id"
    )
    tutor = models.ForeignKey(TutorProfile, on_delete=models.CASCADE, related_name="bookings")
    slot = models.CharField(max_length=80)  # the learner's proposed time, as text
    minutes = models.PositiveSmallIntegerField(default=60)
    message = models.CharField(max_length=500, blank=True)
    share_report = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.REQUESTED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tutor_bookings"

    def __str__(self) -> str:
        return f"Booking {self.pk} ({self.status})"
