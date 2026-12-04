from django.urls import path

from .views import (
    AttemptAudioView,
    AttemptView,
    ConversationRepeatView,
    ConversationVoiceView,
    ListeningView,
    PracticeView,
    SentenceAudioView,
    SentenceListView,
    VoiceDataView,
)

urlpatterns = [
    path("voice/sentences/", SentenceListView.as_view(), name="voice-sentences"),
    path(
        "voice/sentences/<int:pk>/audio/", SentenceAudioView.as_view(), name="voice-sentence-audio"
    ),
    path("voice/practice/", PracticeView.as_view(), name="voice-practice"),
    path("voice/listening/", ListeningView.as_view(), name="voice-listening"),
    path("voice/attempts/<int:pk>/", AttemptView.as_view(), name="voice-attempt"),
    path("voice/attempts/<int:pk>/audio/", AttemptAudioView.as_view(), name="voice-attempt-audio"),
    path(
        "conversations/<int:pk>/voice/", ConversationVoiceView.as_view(), name="conversation-voice"
    ),
    path(
        "conversations/<int:pk>/repeat/",
        ConversationRepeatView.as_view(),
        name="conversation-repeat",
    ),
    path("me/voice-data/", VoiceDataView.as_view(), name="me-voice-data"),
]
