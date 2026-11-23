from rest_framework import serializers

from .services import OUTCOMES


class FrameSerializer(serializers.Serializer):
    frame = serializers.FileField()
    # Measured by the phone for the previous frame (capture end -> response), NFR-PERF-04.
    upload_ms = serializers.IntegerField(min_value=0, max_value=120_000, required=False)


class CardRequestSerializer(serializers.Serializer):
    item_id = serializers.IntegerField(min_value=1)


class HuntResultSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=list(OUTCOMES))
    client_review_id = serializers.UUIDField(required=False, allow_null=True)
