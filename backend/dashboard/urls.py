from django.urls import path

from .views import HeatmapView, LearnerModelView, StatsView

urlpatterns = [
    path("stats/", StatsView.as_view(), name="stats"),
    path("learner-model/", LearnerModelView.as_view(), name="learner-model"),
    path("stats/heatmap/", HeatmapView.as_view(), name="heatmap"),
]
