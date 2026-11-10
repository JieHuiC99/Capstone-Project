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
        connection.ensure_connection()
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
        }
    )
