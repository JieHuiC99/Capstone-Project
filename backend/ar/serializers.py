from rest_framework import serializers

from voice.serializers import DeviceField

from .services import OUTCOMES


class FrameSerializer(serializers.Serializer):
    frame = serializers.FileField()
    device = DeviceField(required=False, default=dict)
    # The phone's own time for its previous frame (capture end -> tags shown), NFR-PERF-04.
    previous_frame_id = serializers.IntegerField(min_value=1, required=False)
    previous_client_ms = serializers.IntegerField(min_value=0, max_value=120_000, required=False)


class CardRequestSerializer(serializers.Serializer):
    item_id = serializers.IntegerField(min_value=1)


class HuntResultSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=list(OUTCOMES))
    client_review_id = serializers.UUIDField(required=False, allow_null=True)
