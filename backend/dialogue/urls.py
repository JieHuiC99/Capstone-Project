from django.urls import path

from .views import (
    ConversationDetailView,
    ConversationListCreateView,
    MessageView,
    ReportView,
    ScenarioListView,
    ScenarioStartView,
    SessionReportView,
    SuggestView,
    TranslateView,
)

urlpatterns = [
    path("conversations/", ConversationListCreateView.as_view(), name="conversations"),
    path("conversations/<int:pk>/", ConversationDetailView.as_view(), name="conversation"),
    path("conversations/<int:pk>/messages/", MessageView.as_view(), name="conversation-messages"),
    path(
        "conversations/<int:pk>/translate/", TranslateView.as_view(), name="conversation-translate"
    ),
    path("conversations/<int:pk>/suggest/", SuggestView.as_view(), name="conversation-suggest"),
    path("conversations/<int:pk>/reports/", ReportView.as_view(), name="conversation-reports"),
    path(
        "conversations/<int:pk>/report/",
        SessionReportView.as_view(),
        name="conversation-session-report",
    ),
    path("scenarios/", ScenarioListView.as_view(), name="scenarios"),
    path("scenarios/<int:pk>/start/", ScenarioStartView.as_view(), name="scenario-start"),
]
