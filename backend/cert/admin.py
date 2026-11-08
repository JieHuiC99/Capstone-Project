from django.contrib import admin

from .models import CertAttempt


@admin.register(CertAttempt)
class CertAttemptAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "level", "score", "max_score", "started_at", "submitted_at"]
    list_filter = ["level"]
