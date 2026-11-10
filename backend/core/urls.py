from django.urls import path

from .views import features, health

urlpatterns = [
    path("health/", health, name="health"),
    path("features/", features, name="features"),
]
