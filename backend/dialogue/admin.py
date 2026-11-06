from django.contrib import admin

from .models import AIReport, Conversation, Scenario


@admin.register(Scenario)
class ScenarioAdmin(admin.ModelAdmin):
    list_display = ["slug", "title", "level", "version"]


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "mode", "scenario", "state", "completed_at", "updated_at"]
    list_filter = ["mode"]


@admin.register(AIReport)
class AIReportAdmin(admin.ModelAdmin):
    """Reports of incorrect AI output, reviewed by the developer (FR-CHAT-04)."""

    list_display = ["id", "created_at", "user", "conversation", "message_index", "reported_text"]
    readonly_fields = ["reported_text"]

    @admin.display(description="Reported message")
    def reported_text(self, report):
        transcript = report.conversation.transcript
        if 0 <= report.message_index < len(transcript):
            return transcript[report.message_index].get("text", "")
        return "(missing)"
