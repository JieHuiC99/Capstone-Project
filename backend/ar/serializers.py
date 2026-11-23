from rest_framework import serializers

from voice.serializers import DeviceField

from .services import OUTCOMES


class FrameSerializer(serializers.Serializer):
    frame = serializers.FileField()
    device = DeviceField(required=False, default=dict)
    # The phone's own time for its previous frame (capture end -> tags shown), NFR-PERF-04.
    previous_frame_id = serializers.IntegerField(min_value=1, required=False)
    previous_client_ms = serializers.IntegerField(min_value=0, max_value=120_000, required=False)


class IdentifySerializer(serializers.Serializer):
    """What's this? (FR-AR-04): a frame and an optional normalised crop (0-1)."""

    frame = serializers.FileField()
    device = DeviceField(required=False, default=dict)
    x = serializers.FloatField(min_value=0, max_value=1, required=False)
    y = serializers.FloatField(min_value=0, max_value=1, required=False)
    w = serializers.FloatField(min_value=0.01, max_value=1, required=False)
    h = serializers.FloatField(min_value=0.01, max_value=1, required=False)

    def validate(self, data):
        given = [k for k in "xywh" if k in data]
        if given and len(given) != 4:
            raise serializers.ValidationError("A crop needs x, y, w and h.")
        if given and (data["x"] + data["w"] > 1.0001 or data["y"] + data["h"] > 1.0001):
            raise serializers.ValidationError("The crop must lie inside the picture.")
        data["crop"] = {k: data[k] for k in "xywh"} if given else None
        return data


class CardRequestSerializer(serializers.Serializer):
    item_id = serializers.IntegerField(min_value=1)


class HuntResultSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=list(OUTCOMES))
    client_review_id = serializers.UUIDField(required=False, allow_null=True)
