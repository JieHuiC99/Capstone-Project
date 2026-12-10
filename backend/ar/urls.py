from django.urls import path

from .views import (
    CardView,
    DetectView,
    HuntResultView,
    HuntView,
    IdentifyView,
    SayView,
    VocabularyView,
)

urlpatterns = [
    path("ar/detect/", DetectView.as_view(), name="ar-detect"),
    path("ar/vocabulary/", VocabularyView.as_view(), name="ar-vocabulary"),
    path("ar/identify/", IdentifyView.as_view(), name="ar-identify"),
    path("ar/cards/", CardView.as_view(), name="ar-cards"),
    path("ar/hunt/", HuntView.as_view(), name="ar-hunt"),
    path("ar/hunt/<int:card_id>/result/", HuntResultView.as_view(), name="ar-hunt-result"),
    path("ar/say/<int:item_id>/", SayView.as_view(), name="ar-say"),
]
