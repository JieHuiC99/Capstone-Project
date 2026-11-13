from django.urls import path

from .anki_views import (
    CardActionView,
    CardDetailView,
    CardListView,
    CustomStudyView,
    DeckSettingsView,
    ExportView,
    ImportView,
)
from .planner import PlanView
from .reading import MineView, TextsView, TokensView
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
    # FR-FSRS-07..12: Anki-style deck options, browser, custom study, import/export (ADR-013)
    path("decks/<str:language>/settings/", DeckSettingsView.as_view(), name="deck-settings"),
    path("cards/", CardListView.as_view(), name="cards"),
    path("cards/<int:pk>/", CardDetailView.as_view(), name="card-detail"),
    path("cards/<int:pk>/action/", CardActionView.as_view(), name="card-action"),
    path("study/custom/", CustomStudyView.as_view(), name="custom-study"),
    path("import/", ImportView.as_view(), name="import"),
    # FR-READ-01: reading and sentence mining
    path("read/texts/", TextsView.as_view(), name="read-texts"),
    # FR-CERT-04: exam-date planner
    path("plan/", PlanView.as_view(), name="plan"),
    path("read/tokens/", TokensView.as_view(), name="read-tokens"),
    path("cards/from-sentence/", MineView.as_view(), name="cards-from-sentence"),
    path("export/cards.csv", ExportView.as_view(), name="export-cards"),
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
