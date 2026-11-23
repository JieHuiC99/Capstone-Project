from django.db import models

from accounts.models import Profile


class ArFrame(models.Model):
    """Timings of one camera-AR frame, for NFR-PERF-04 (p50/p90 upload, detect, total).

    Numbers only: no image, box, label or anything derived from the picture is stored
    (NFR-PRIV-02). ``client_total_ms`` (capture finished -> tags shown) is reported by the phone
    with its next frame; upload and network time is client_total_ms - server_ms.
    """

    class Kind(models.TextChoices):
        DETECT = "detect", "Live tags (detector)"
        IDENTIFY = "identify", "What's this? (CLIP)"  # FR-AR-04, ADR-017

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="ar_frames"
    )
    kind = models.CharField(max_length=8, choices=Kind.choices, default=Kind.DETECT)
    created_at = models.DateTimeField(auto_now_add=True)
    decode_ms = models.PositiveIntegerField(null=True, blank=True)
    infer_ms = models.PositiveIntegerField(null=True, blank=True)
    server_ms = models.PositiveIntegerField()
    client_total_ms = models.PositiveIntegerField(null=True, blank=True)
    tag_count = models.PositiveSmallIntegerField(default=0)
    model = models.CharField(max_length=80, blank=True, default="")
    device = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "ar_frames"
        indexes = [models.Index(fields=["user", "-created_at"], name="ar_frames_user_recent")]

    def __str__(self) -> str:
        return f"ArFrame {self.pk}"
