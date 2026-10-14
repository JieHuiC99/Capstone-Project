"""Root URL configuration.

/api/me/      the signed-in learner's profile (accounts)
/admin/       Django admin, developer only
"""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("api/", include("accounts.urls")),
    path("admin/", admin.site.urls),
]
