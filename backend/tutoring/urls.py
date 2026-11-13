from django.urls import path

from . import views

urlpatterns = [
    # learner side (FR-TUTOR-01)
    path("tutor-links/", views.LearnerLinksView.as_view(), name="tutor-links"),
    path("tutor-links/<int:pk>/", views.LearnerLinkView.as_view(), name="tutor-link"),
    path("assignments/", views.AssignmentsView.as_view(), name="assignments"),
    path(
        "assignments/<int:pk>/accept/",
        views.AcceptAssignmentView.as_view(),
        name="assignment-accept",
    ),
    # tutor side (FR-TUTOR-02)
    path("tutor/join/", views.JoinView.as_view(), name="tutor-join"),
    path("tutor/learners/", views.TutorLearnersView.as_view(), name="tutor-learners"),
    path("tutor/learners/<int:pk>/", views.LearnerSummaryView.as_view(), name="tutor-learner"),
    path("tutor/learners/<int:pk>/assign/", views.AssignView.as_view(), name="tutor-assign"),
    path("tutor/profile/", views.OwnTutorProfileView.as_view(), name="tutor-profile"),
    # directory and bookings, no payments (FR-TUTOR-03)
    path("tutors/", views.DirectoryView.as_view(), name="tutors"),
    path("bookings/", views.BookingsView.as_view(), name="bookings"),
    path("bookings/<int:pk>/respond/", views.RespondView.as_view(), name="booking-respond"),
]
