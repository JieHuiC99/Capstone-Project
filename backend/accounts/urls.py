from django.urls import path

from .views import ConsentView, MeView

urlpatterns = [
    path("me/", MeView.as_view(), name="me"),
    path("me/consent/", ConsentView.as_view(), name="me-consent"),
]
