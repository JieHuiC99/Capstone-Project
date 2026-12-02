from django.urls import path

from . import views

urlpatterns = [
    path("live/topics/", views.TopicsView.as_view(), name="live-topics"),
    path("live/rooms/", views.RoomsView.as_view(), name="live-rooms"),
    path("live/rooms/join/", views.JoinView.as_view(), name="live-join"),
    path("live/rooms/<int:pk>/", views.RoomView.as_view(), name="live-room"),
    path("live/rooms/<int:pk>/consent/", views.ConsentView.as_view(), name="live-consent"),
    path("live/rooms/<int:pk>/messages/", views.MessagesView.as_view(), name="live-messages"),
    path("live/rooms/<int:pk>/voice/", views.VoiceView.as_view(), name="live-voice"),
    path("live/rooms/<int:pk>/voice/send/", views.VoiceSendView.as_view(), name="live-voice-send"),
    path("live/rooms/<int:pk>/hint/", views.HintView.as_view(), name="live-hint"),
    path("live/rooms/<int:pk>/end/", views.EndView.as_view(), name="live-end"),
    path("live/rooms/<int:pk>/summary/", views.SummaryView.as_view(), name="live-summary"),
    path(
        "live/rooms/<int:pk>/summary/accept/",
        views.AcceptView.as_view(),
        name="live-summary-accept",
    ),
    path("live/rooms/<int:pk>/latency/", views.LatencyView.as_view(), name="live-latency"),
    path(
        "live/rooms/<int:pk>/tutor-panel/",
        views.TutorPanelView.as_view(),
        name="live-tutor-panel",
    ),
]
