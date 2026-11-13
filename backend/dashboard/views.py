from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .stats import learner_stats


class StatsQuery(serializers.Serializer):
    days = serializers.IntegerField(min_value=7, max_value=90, default=30)
    # FR-UI-02: the phone's IANA time zone, so "today" and the streak follow local days.
    tz = serializers.CharField(max_length=64, required=False, default="UTC")

    def validate_tz(self, value: str) -> ZoneInfo:
        try:
            return ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise serializers.ValidationError("Unknown time zone.") from exc


class StatsView(APIView):
    """GET the learner's progress figures, computed from the source tables (FR-DASH-01/02)."""

    def get(self, request):
        query = StatsQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = query.validated_data
        return Response(learner_stats(request.user.id, days=data["days"], tz=data["tz"]))


class LearnerModelQuery(serializers.Serializer):
    tz = serializers.CharField(max_length=64, required=False, default="UTC")

    def validate_tz(self, value: str) -> ZoneInfo:
        return StatsQuery().validate_tz(value)


class LearnerModelView(APIView):
    """GET the forgetting forecast, words at risk and skill estimates (FR-DASH-03)."""

    def get(self, request):
        from .learner_model import learner_model

        query = LearnerModelQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        return Response(learner_model(request.user.id, tz=query.validated_data["tz"]))


class HeatmapQuery(StatsQuery):
    days = serializers.IntegerField(min_value=7, max_value=400, default=365)


class HeatmapView(APIView):
    """GET reviews per local day for a year-long calendar, like Anki's heatmap (FR-DASH-04).

    Across all languages, like the streak: it shows the study habit.
    """

    def get(self, request):
        from django.utils import timezone

        from .stats import reviews_per_day, streak

        query = HeatmapQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        days, tz = query.validated_data["days"], query.validated_data["tz"]
        now = timezone.now()
        rows = reviews_per_day(request.user.id, days, now.astimezone(tz).date(), tz)
        longest = run = 0
        for row in rows:
            run = run + 1 if row["count"] else 0
            longest = max(longest, run)
        active = [r for r in rows if r["count"]]
        return Response(
            {
                "days": [{"date": r["date"], "count": r["count"]} for r in rows],
                "current_streak": streak(request.user.id, now, tz),
                "longest_streak": longest,
                "active_days": len(active),
                "total_reviews": sum(r["count"] for r in rows),
                "max_per_day": max((r["count"] for r in rows), default=0),
            }
        )
