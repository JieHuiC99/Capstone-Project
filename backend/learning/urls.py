from django.urls import path

from .views import AddWordView, DueQueueView, KanaView, ReviewView

urlpatterns = [
    path("reviews/due/", DueQueueView.as_view(), name="reviews-due"),
    path("reviews/", ReviewView.as_view(), name="reviews"),
    path("cards/from-word/", AddWordView.as_view(), name="cards-from-word"),
    path("kana/", KanaView.as_view(), name="kana"),
]
