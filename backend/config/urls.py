"""Root URL configuration.

/api/health/  public liveness check (core)
/api/me/      the signed-in learner's profile (accounts)
/admin/       Django admin, developer only
"""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("api/", include("core.urls")),
    path("api/", include("accounts.urls")),
    path("admin/", admin.site.urls),
]
