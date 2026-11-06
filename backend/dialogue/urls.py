from django.urls import path

from .views import ConversationDetailView, ConversationListCreateView, MessageView, ReportView

urlpatterns = [
    path("conversations/", ConversationListCreateView.as_view(), name="conversations"),
    path("conversations/<int:pk>/", ConversationDetailView.as_view(), name="conversation"),
    path("conversations/<int:pk>/messages/", MessageView.as_view(), name="conversation-messages"),
    path("conversations/<int:pk>/reports/", ReportView.as_view(), name="conversation-reports"),
]
