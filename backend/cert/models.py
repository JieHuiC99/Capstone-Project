"""Mock certification tests (docs/data-model.md, FR-CERT-01)."""

from django.db import models

from accounts.models import Profile


class CertAttempt(models.Model):
    """One mock test: the questions as generated (with answer key), then the scored result."""

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="cert_attempts"
    )
    level = models.CharField(max_length=2, choices=Profile.Level.choices)
    questions = models.JSONField()  # includes the answer key; never sent before submission
    answers = models.JSONField(default=dict, blank=True)
    score = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    max_score = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    breakdown = models.JSONField(default=list, blank=True)  # per-question results
    scorer = models.CharField(max_length=80, blank=True, default="")
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "cert_attempts"
        indexes = [models.Index(fields=["user", "-started_at"], name="cert_attempts_user_recent")]

    def __str__(self) -> str:
        return f"CertAttempt {self.pk} ({self.level})"
