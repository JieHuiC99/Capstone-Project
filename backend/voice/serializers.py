import json

from rest_framework import serializers

from .models import PracticeSentence, VoiceAttempt

MAX_DEVICE_JSON = 1000


class PracticeSentenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = PracticeSentence
        fields = ["id", "level", "text", "meaning"]
        read_only_fields = fields


class DeviceField(serializers.Field):
    """Device info sent as a JSON string in multipart forms, or an object in JSON."""

    def to_internal_value(self, data):
        if isinstance(data, str):
            if len(data) > MAX_DEVICE_JSON:
                raise serializers.ValidationError("Device info is too long.")
            try:
                data = json.loads(data or "{}")
            except ValueError as exc:
                raise serializers.ValidationError("Device info must be JSON.") from exc
        if not isinstance(data, dict):
            raise serializers.ValidationError("Device info must be an object.")
        # Keep only short scalar values: model name, OS version, app version.
        return {
            str(k)[:40]: v if isinstance(v, int | float | bool) else str(v)[:80]
            for k, v in list(data.items())[:10]
        }

    def to_representation(self, value):
        return value


class UploadSerializer(serializers.Serializer):
    audio = serializers.FileField()
    device = DeviceField(required=False, default=dict)


class RepeatUploadSerializer(UploadSerializer):
    # A sentence from the same conversation (checked in the view).
    text = serializers.CharField(max_length=300, trim_whitespace=True)


class TurnUploadSerializer(UploadSerializer):
    # The app's id for this send; a retry with the same id returns the saved turn.
    turn_id = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")


class PracticeUploadSerializer(UploadSerializer):
    sentence_id = serializers.IntegerField(min_value=1)
    # FR-VOICE-06: the same scoring, recorded as shadowing (repeat straight after listening).
    mode = serializers.ChoiceField(
        choices=["practice", "shadowing"], required=False, default="practice"
    )


class AttemptTimingSerializer(serializers.ModelSerializer):
    """The phone reports its end-to-end time after playing the reply (NFR-PERF-01)."""

    client_total_ms = serializers.IntegerField(min_value=0, max_value=120_000)
    device = DeviceField(required=False)

    class Meta:
        model = VoiceAttempt
        fields = ["client_total_ms", "device"]


class AttemptSerializer(serializers.ModelSerializer):
    has_audio = serializers.SerializerMethodField()

    class Meta:
        model = VoiceAttempt
        fields = [
            "id",
            "kind",
            "transcript",
            "cer",
            "score",
            "audio_seconds",
            "decode_ms",
            "asr_ms",
            "dialogue_ms",
            "tts_ms",
            "server_ms",
            "client_total_ms",
            "has_audio",
            "created_at",
        ]
        read_only_fields = fields

    def get_has_audio(self, attempt) -> bool:
        return bool(attempt.reply_audio)
