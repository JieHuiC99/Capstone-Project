"""Live rooms: two learners talk in the target language, Lotl facilitates (FR-LIVE-01..04).

Django is the system of record (ADR-020). The Supabase Realtime channel only tells
members to fetch (ADR-031); it never carries message text.

* A room has a 6-character code (shown as text and QR) that works for LIVE_CODE_MINUTES
  while the room is waiting, and at most two members.
* The room starts only when both members have consented (NFR-PRIV-03).
* Each message gets the next per-room sequence number in the transaction that stores it,
  so a reconnecting client can ask for everything after the last number it saw.
* Grammar feedback is stored on the message and returned to its author only.
"""

import secrets

from django.db import models
from django.db.models import Q

from accounts.models import Profile

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I
CODE_LENGTH = 6
MAX_MEMBERS = 2


def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


class LiveRoom(models.Model):
    class Mode(models.TextChoices):
        PEER = "peer", "Two learners"
        TUTOR = "tutor", "Learner and linked tutor"  # FR-LIVE-04

    class Status(models.TextChoices):
        WAITING = "waiting", "Waiting for the partner and consent"
        ACTIVE = "active", "Talking"
        ENDED = "ended", "Ended"

    code = models.CharField(max_length=CODE_LENGTH, default=new_code)
    # SET_NULL: deleting the host's account keeps the partner's own copy of the room.
    host = models.ForeignKey(
        Profile,
        on_delete=models.SET_NULL,
        null=True,
        related_name="hosted_live_rooms",
        db_column="host_id",
    )
    language = models.CharField(max_length=2, choices=Profile.Language.choices)
    level = models.CharField(max_length=2, choices=Profile.Level.choices)
    mode = models.CharField(max_length=5, choices=Mode.choices, default=Mode.PEER)
    tutor_link = models.ForeignKey(
        "tutoring.TutorLink",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="live_rooms",
    )
    topic = models.CharField(max_length=60, blank=True, default="")  # live_topics.json slug
    scenario = models.ForeignKey(
        "dialogue.Scenario", on_delete=models.SET_NULL, null=True, blank=True
    )
    status = models.CharField(max_length=7, choices=Status.choices, default=Status.WAITING)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()  # the code stops working after this while waiting
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    last_seq = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "live_rooms"
        constraints = [
            # A code is unique among rooms that are not over, so it can be reused later.
            models.UniqueConstraint(
                fields=["code"], condition=~Q(status="ended"), name="live_rooms_open_code"
            )
        ]

    def __str__(self) -> str:
        return f"LiveRoom {self.pk} ({self.status})"


class LiveMember(models.Model):
    class Role(models.TextChoices):
        HOST = "host", "Host"
        GUEST = "guest", "Guest"

    room = models.ForeignKey(LiveRoom, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="live_memberships", db_column="user_id"
    )
    role = models.CharField(max_length=5, choices=Role.choices)
    joined_at = models.DateTimeField(auto_now_add=True)
    consented_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "live_members"
        constraints = [models.UniqueConstraint(fields=["room", "user"], name="live_members_unique")]

    def __str__(self) -> str:
        return f"LiveMember {self.pk} ({self.role})"


class LiveMessage(models.Model):
    class Via(models.TextChoices):
        TEXT = "text", "Typed"
        VOICE = "voice", "Push-to-talk, recognised by the server ASR"

    room = models.ForeignKey(LiveRoom, on_delete=models.CASCADE, related_name="messages")
    seq = models.PositiveIntegerField()
    author = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="live_messages", db_column="author_id"
    )
    text = models.TextField()
    via = models.CharField(max_length=5, choices=Via.choices, default=Via.TEXT)
    client_msg_id = models.CharField(max_length=40)  # makes a resend idempotent
    feedback = models.JSONField(default=list, blank=True)  # author only (ADR-004 findings)
    deleted = models.BooleanField(default=False)  # blanked by "Delete voice data"
    # The push-to-talk attempt this message was sent from (one message per attempt).
    voice_attempt = models.OneToOneField(
        "voice.VoiceAttempt",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="live_message",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "live_messages"
        ordering = ["room", "seq"]
        constraints = [
            models.UniqueConstraint(fields=["room", "seq"], name="live_messages_seq"),
            models.UniqueConstraint(
                fields=["room", "author", "client_msg_id"], name="live_messages_client_id"
            ),
        ]

    def __str__(self) -> str:
        return f"LiveMessage {self.room_id}#{self.seq}"


class LiveSummary(models.Model):
    """What one member gets at the end: their words, findings and suggested cards."""

    room = models.ForeignKey(LiveRoom, on_delete=models.CASCADE, related_name="summaries")
    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="live_summaries", db_column="user_id"
    )
    payload = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "live_summaries"
        constraints = [
            models.UniqueConstraint(fields=["room", "user"], name="live_summaries_unique")
        ]

    def __str__(self) -> str:
        return f"LiveSummary {self.room_id}/{self.user_id}"


class LiveLatencyRun(models.Model):
    """One delay measurement from the live room's measure mode (NFR-PERF-05).

    Timings only: no message text. ``samples_ms`` are round trips measured on one device's own
    clock (ping to the partner's automatic echo), so one-way delay is half of each.
    """

    room = models.ForeignKey(LiveRoom, on_delete=models.CASCADE, related_name="latency_runs")
    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="live_latency_runs", db_column="user_id"
    )
    kind = models.CharField(max_length=10, default="message")
    samples_ms = models.JSONField(default=list)
    sent = models.PositiveIntegerField()
    lost = models.PositiveIntegerField(default=0)
    path = models.CharField(max_length=80, blank=True)  # e.g. "laptop web <-> Android Expo Go"
    device = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "live_latency_runs"

    def __str__(self) -> str:
        return f"LiveLatencyRun {self.pk} ({self.kind}, n={len(self.samples_ms)})"
