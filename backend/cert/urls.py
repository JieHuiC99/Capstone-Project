from django.urls import path

from .paper_views import ExamsView, MarkView, NoteCardView, PaperDetailView, PapersView
from .views import (
    AttemptDetailView,
    AttemptListCreateView,
    ExamInfoView,
    MissedCardsView,
    SubmitView,
)

urlpatterns = [
    path("cert/attempts/", AttemptListCreateView.as_view(), name="cert-attempts"),
    path("cert/attempts/<int:pk>/", AttemptDetailView.as_view(), name="cert-attempt"),
    path("cert/attempts/<int:pk>/submit/", SubmitView.as_view(), name="cert-submit"),
    path("cert/attempts/<int:pk>/missed/", MissedCardsView.as_view(), name="cert-missed"),
    path("cert/exam/", ExamInfoView.as_view(), name="cert-exam"),
    # FR-CERT-03: bring-your-own official past papers (ADR-014)
    path("papers/exams/", ExamsView.as_view(), name="paper-exams"),
    path("papers/", PapersView.as_view(), name="papers"),
    path("papers/<int:pk>/", PaperDetailView.as_view(), name="paper"),
    path("papers/<int:pk>/mark/", MarkView.as_view(), name="paper-mark"),
    path("papers/<int:pk>/notes/", NoteCardView.as_view(), name="paper-note"),
]
