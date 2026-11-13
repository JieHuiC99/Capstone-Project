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


class PaperAttempt(models.Model):
    """One official past paper done on the learner's own copy (FR-CERT-03, ADR-014).

    Lotl stores no question text: only the paper's name as the learner typed it, the option
    number chosen for each question, the answer key the learner entered, the time spent per
    section and the marked result.
    """

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="paper_attempts"
    )
    exam = models.CharField(max_length=20)  # id from content/<code>/exams.json, e.g. "jlpt-n5"
    language = models.CharField(max_length=2, choices=Profile.Language.choices)
    label = models.CharField(max_length=80)  # e.g. "TOPIK 91 I" (the learner's own text)
    sections = models.JSONField()  # the section layout used (question counts may be edited)
    answers = models.JSONField(default=dict, blank=True)  # {section: [option number or null]}
    answer_key = models.JSONField(default=dict, blank=True)  # {section: [option number]}
    seconds = models.JSONField(default=dict, blank=True)  # {section: seconds spent}
    result = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    marked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "paper_attempts"
        indexes = [models.Index(fields=["user", "-created_at"], name="paper_attempts_user_recent")]

    def __str__(self) -> str:
        return f"PaperAttempt {self.pk} ({self.exam})"
