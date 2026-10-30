from rest_framework import serializers

from .models import Card, ReviewLog

MAX_REVIEW_DURATION_MS = 10 * 60 * 1000  # longer than 10 minutes is not a real answer time


class CardSerializer(serializers.ModelSerializer):
    expression = serializers.CharField(source="item.content.expression", read_only=True)
    reading = serializers.CharField(source="item.content.reading", read_only=True)
    meaning = serializers.CharField(source="item.content.meaning", read_only=True)
    level = serializers.CharField(source="item.level", read_only=True)

    class Meta:
        model = Card
        fields = ["id", "expression", "reading", "meaning", "level", "state", "due", "last_review"]
        read_only_fields = fields


class ReviewInputSerializer(serializers.Serializer):
    card_id = serializers.IntegerField(min_value=1)
    rating = serializers.ChoiceField(choices=ReviewLog.Rating.choices)
    duration_ms = serializers.IntegerField(
        min_value=0, max_value=MAX_REVIEW_DURATION_MS, required=False, allow_null=True
    )
