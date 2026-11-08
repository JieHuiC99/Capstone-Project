from django.contrib import admin

from .models import PracticeSentence, VoiceAttempt


@admin.register(PracticeSentence)
class PracticeSentenceAdmin(admin.ModelAdmin):
    list_display = ["id", "level", "text", "meaning"]
    list_filter = ["level"]


@admin.register(VoiceAttempt)
class VoiceAttemptAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "created_at",
        "kind",
        "score",
        "asr_ms",
        "dialogue_ms",
        "tts_ms",
        "server_ms",
        "client_total_ms",
    ]
    list_filter = ["kind"]
