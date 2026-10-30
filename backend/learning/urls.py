from django.urls import path

from .views import DueQueueView, ReviewView

urlpatterns = [
    path("reviews/due/", DueQueueView.as_view(), name="reviews-due"),
    path("reviews/", ReviewView.as_view(), name="reviews"),
]
