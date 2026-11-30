import logging

from django.db import DatabaseError, connection
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

logger = logging.getLogger(__name__)


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Public liveness check: is the API up, and can it reach its database?"""
    try:
        # A real query, not just a connection: the hosted demo's weekly ping (ADR-022) must
        # count as database activity so the free Supabase project is not paused.
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        logger.exception("Health check could not connect to the database.")
        return Response({"status": "degraded", "database": "unavailable"}, status=503)
    return Response({"status": "ok", "database": "ok"})


@api_view(["GET"])
def features(request):
    """What this server offers, so the app can hide what is switched off (ADR-006).

    Answered from settings only: nothing here imports or loads a model.
    """
    from django.conf import settings

    return Response(
        {
            "speech_input": settings.VOICE_ASR_ENABLED,
            "server_speech": settings.VOICE_SERVER_TTS_ENABLED,
            "dialogue_model": settings.DIALOGUE_MODEL,
            "free_text_scoring": settings.CERT_SIMILARITY.rsplit(".", 1)[-1],
            # Camera AR (ADR-016) and the languages whose Say it mode can score speech.
            "ar": settings.VISION_AR_ENABLED,
            "ar_say_languages": settings.AR_SAY_LANGUAGES if settings.VOICE_ASR_ENABLED else [],
            # Live rooms (FR-LIVE-01, ADR-020) and Lotl's silence hint delay.
            "live_rooms": settings.LIVE_ROOMS_ENABLED,
            "live_hint_seconds": settings.LIVE_HINT_SECONDS,
        }
    )


@api_view(["GET"])
def languages_view(request):
    """The languages a learner can study, with their levels and phone voice (ADR-011).

    ``available`` is true when the language has seeded content to learn from.
    """
    from core import languages
    from learning.models import Item

    seeded = set(  # camera-AR words alone do not make a language available
        Item.objects.filter(added_by__isnull=True)
        .exclude(kind=Item.Kind.OBJECT)
        .values_list("level", flat=True)
        .distinct()
    )
    return Response(
        {
            "languages": [
                {
                    "code": pack.code,
                    "name": pack.name,
                    "native": pack.native,
                    "framework": pack.framework,
                    "levels": [{"code": c, "label": label} for c, label in pack.levels.items()],
                    "tts_locale": pack.tts_locale,
                    "alphabet_lessons": pack.has_alphabet_lessons,
                    "available": any(level in seeded for level in pack.levels),
                }
                for pack in languages.packs()
            ]
        }
    )
