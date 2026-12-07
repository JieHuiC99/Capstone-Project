"""Tutors who follow a learner's progress (FR-TUTOR-01/02, ADR-015).

* A learner invites a tutor with a one-time code and chooses what the tutor may see
  (scopes). The learner can change the scopes or revoke the link at any time.
* A tutor can assign a word list; the learner decides whether to add it.
* The tutor directory and lesson bookings (FR-TUTOR-03) were removed on 5 Dec 2026: payments
  and finding tutors are outside the project's scope; tutors are invited by code.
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
