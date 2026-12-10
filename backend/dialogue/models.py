"""Conversations, roleplay scenarios and AI-output reports (docs/data-model.md)."""

from django.db import models

from accounts.models import Profile


class Scenario(models.Model):
    """A human-authored roleplay script run as a finite-state machine (FR-RP-01).

    ``script`` holds the states, the learner intents allowed in each state,
    the authored partner lines and the vocabulary practised. ``version`` is
    bumped whenever the script changes, so results stay traceable to the
    script that produced them.
    """

    slug = models.SlugField(max_length=60, unique=True)
    title = models.CharField(max_length=120)
    level = models.CharField(max_length=2, choices=Profile.Level.choices)
    script = models.JSONField()
    version = models.PositiveIntegerField(default=1)
    # An unpublished scenario is hidden from the lists and cannot be started; the row stays,
    # because past conversations point at it (PROTECT) and must keep opening.
    published = models.BooleanField(default=True)

    class Meta:
        db_table = "scenarios"
        ordering = ["level", "id"]

    def __str__(self) -> str:
        return f"{self.title} (v{self.version})"


class Conversation(models.Model):
    """One free chat or roleplay session.

    ``transcript`` is a list of messages, appended in order under a row lock.
    Learner messages carry grammar feedback; partner messages carry the model,
    latency and the language-filter outcome (evaluation data for FR-CHAT-01,
    FR-CHAT-02 and L-14).
    """

    class Mode(models.TextChoices):
        CHAT = "chat", "Free chat"
        ROLEPLAY = "roleplay", "Roleplay"
        VOICE = "voice", "Voice practice"

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="conversations"
    )
    scenario = models.ForeignKey(
        Scenario, on_delete=models.PROTECT, null=True, blank=True, related_name="conversations"
    )
    scenario_version = models.PositiveIntegerField(null=True, blank=True)
    mode = models.CharField(max_length=16, choices=Mode.choices, default=Mode.CHAT)
    # The language of this conversation (ADR-011); free chats are resumed per language.
    language = models.CharField(
        max_length=2, choices=Profile.Language.choices, default=Profile.Language.JAPANESE
    )
    # Current roleplay state; empty for free chat.
    state = models.CharField(max_length=60, blank=True, default="")
    transcript = models.JSONField(default=list)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "conversations"
        indexes = [models.Index(fields=["user", "-updated_at"], name="conversations_user_recent")]

    def __str__(self) -> str:
        return f"Conversation {self.pk} ({self.mode})"


class AIReport(models.Model):
    """A learner's report that an AI message was wrong or unhelpful (FR-CHAT-04)."""

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="ai_reports"
    )
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="reports")
    message_index = models.PositiveIntegerField()
    note = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ai_reports"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "conversation", "message_index"], name="ai_reports_unique_message"
            )
        ]

    def __str__(self) -> str:
        return f"Report {self.pk}: conversation {self.conversation_id} #{self.message_index}"
