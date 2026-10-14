from django.contrib import admin

from .models import Profile


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ["user_id", "display_name", "level", "desired_retention", "updated_at"]
    list_filter = ["level", "target_cert"]
    readonly_fields = ["user_id", "created_at", "updated_at"]
