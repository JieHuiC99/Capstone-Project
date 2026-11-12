from django.urls import path

from .views import (
    AddWordView,
    DueQueueView,
    KanaLessonCompleteView,
    KanaLessonsView,
    KanaView,
    ReviewView,
    WeakPointsView,
)

urlpatterns = [
    path("reviews/due/", DueQueueView.as_view(), name="reviews-due"),
    path("reviews/", ReviewView.as_view(), name="reviews"),
    path("cards/from-word/", AddWordView.as_view(), name="cards-from-word"),
    path("kana/", KanaView.as_view(), name="kana"),
    path("weak-points/", WeakPointsView.as_view(), name="weak-points"),
    path("kana/lessons/", KanaLessonsView.as_view(), name="kana-lessons"),
    path(
        "kana/lessons/<slug:lesson_id>/complete/",
        KanaLessonCompleteView.as_view(),
        name="kana-lesson-complete",
    ),
]
