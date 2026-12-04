"""Voice practice data (docs/data-model.md, ADR-005)."""

from django.db import models

from accounts.models import Profile
from dialogue.models import Conversation


class PracticeSentence(models.Model):
    """A short reference sentence the learner reads aloud (FR-VOICE-03)."""

    level = models.CharField(max_length=2, choices=Profile.Level.choices)
    text = models.CharField(max_length=120)
    meaning = models.CharField(max_length=200)
    sequence = models.PositiveIntegerField(default=0)
    source = models.CharField(max_length=300)
    licence = models.CharField(max_length=200)

    class Meta:
        db_table = "practice_sentences"
        ordering = ["level", "sequence", "id"]
        constraints = [
            models.UniqueConstraint(fields=["level", "text"], name="practice_sentences_unique")
        ]

    def __str__(self) -> str:
        return self.text


class VoiceAttempt(models.Model):
    """One recorded utterance and how the pipeline handled it.

    Evaluation data for NFR-PERF-01/02 (per-stage latency) and NFR-ACC-01 (CER).
    The uploaded audio is never stored (``audio_retained`` stays false); only
    the synthesised reply may be kept, as a file deleted after
    VOICE_REPLY_RETENTION_HOURS or on request (FR-PRIV-01, NFR-PRIV-01).
    """

    class Kind(models.TextChoices):
        PRACTICE = "practice", "Reference-sentence practice"
        CONVERSATION = "conversation", "Spoken conversation turn"
        LISTENING = "listening", "Listening practice (typed answer)"  # FR-VOICE-05
        SHADOWING = "shadowing", "Shadowing (listen, then repeat)"  # FR-VOICE-06
        AR = "ar", "Camera AR: say the labelled word"  # FR-AR-03
        LIVE = "live", "Live room: push-to-talk turn"  # FR-LIVE-02
        REPEAT = "repeat", "Conversation: say a sentence again"  # FR-VOICE-08

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="voice_attempts"
    )
    kind = models.CharField(max_length=16, choices=Kind.choices)
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="voice_attempts",
    )
    sentence = models.ForeignKey(PracticeSentence, on_delete=models.SET_NULL, null=True, blank=True)
    reference_text = models.TextField(blank=True, default="")
    transcript = models.TextField(blank=True, default="")
    cer = models.FloatField(null=True, blank=True)  # kana-normalised
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    audio_seconds = models.FloatField(null=True, blank=True)
    # Server-side stage timings (ms).
    decode_ms = models.PositiveIntegerField(null=True, blank=True)
    asr_ms = models.PositiveIntegerField(null=True, blank=True)
    dialogue_ms = models.PositiveIntegerField(null=True, blank=True)
    tts_ms = models.PositiveIntegerField(null=True, blank=True)
    server_ms = models.PositiveIntegerField(null=True, blank=True)
    # Reported by the phone afterwards: end of recording -> reply ready to play.
    client_total_ms = models.PositiveIntegerField(null=True, blank=True)
    model_versions = models.JSONField(default=dict, db_column="models")
    device = models.JSONField(default=dict, blank=True)
    audio_retained = models.BooleanField(default=False)
    reply_audio = models.CharField(max_length=200, blank=True, default="")  # file name
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "voice_attempts"
        indexes = [models.Index(fields=["user", "-created_at"], name="voice_attempts_user_recent")]

    def __str__(self) -> str:
        return f"VoiceAttempt {self.pk} ({self.kind})"
