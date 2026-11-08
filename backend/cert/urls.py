from django.urls import path

from .views import AttemptDetailView, AttemptListCreateView, SubmitView

urlpatterns = [
    path("cert/attempts/", AttemptListCreateView.as_view(), name="cert-attempts"),
    path("cert/attempts/<int:pk>/", AttemptDetailView.as_view(), name="cert-attempt"),
    path("cert/attempts/<int:pk>/submit/", SubmitView.as_view(), name="cert-submit"),
]
