from django.urls import path

from .views import LearnerModelView, StatsView

urlpatterns = [
    path("stats/", StatsView.as_view(), name="stats"),
    path("learner-model/", LearnerModelView.as_view(), name="learner-model"),
]
