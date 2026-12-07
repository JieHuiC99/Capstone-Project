"""Root URL configuration.

/api/health/  public liveness check (core)
/api/me/      the signed-in learner's profile (accounts)
/api/reviews/ FSRS due queue and ratings (learning)
/api/conversations/, /api/scenarios/  free chat and roleplay (dialogue)
/api/voice/, /api/me/voice-data/  voice practice and spoken turns (voice)
/api/cert/    mock certification tests (cert)
/api/stats/   progress dashboard figures (dashboard)
/api/ar/      camera AR: look & label, Lotl's hunt, say it (ar, ADR-016)
/api/live/    live rooms for two learners (live, ADR-020)
/admin/       Django admin, only with DEBUG on (local development; never on the hosted demo)
"""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "Lotl admin"
admin.site.site_title = "Lotl admin"
admin.site.index_title = "Learning data"

urlpatterns = [
    path("api/", include("core.urls")),
    path("api/", include("accounts.urls")),
    path("api/", include("learning.urls")),
    path("api/", include("dialogue.urls")),
    path("api/", include("voice.urls")),
    path("api/", include("cert.urls")),
    path("api/", include("dashboard.urls")),
    path("api/", include("tutoring.urls")),
    path("api/", include("ar.urls")),
    path("api/", include("live.urls")),
    # The hosted relay forwards /admin to Django: no public login page in production.
]
if settings.DEBUG:
    urlpatterns.append(path("admin/", admin.site.urls))
