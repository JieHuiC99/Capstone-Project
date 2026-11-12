from django.urls import path

from .views import features, health, languages_view

urlpatterns = [
    path("health/", health, name="health"),
    path("features/", features, name="features"),
    path("languages/", languages_view, name="languages"),
]
