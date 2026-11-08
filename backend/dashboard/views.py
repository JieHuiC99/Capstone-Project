from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .stats import learner_stats


class StatsQuery(serializers.Serializer):
    days = serializers.IntegerField(min_value=7, max_value=90, default=30)


class StatsView(APIView):
    """GET the learner's progress figures, computed from the source tables (FR-DASH-01/02)."""

    def get(self, request):
        query = StatsQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        return Response(learner_stats(request.user.id, days=query.validated_data["days"]))
