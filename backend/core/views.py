import logging
import time

from django.db import DatabaseError, connection
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

logger = logging.getLogger(__name__)


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Public liveness check: is the API up, and can it reach its database?

    ``?deep=1`` also asks whether the conversation model answers (NFR-ACCESS-01), so a
    monitor can tell "server down" from "server up but AI down". That answer is cached for
    a minute, so pinging it often costs at most one model call a minute.
    """
    try:
        # A real query, not just a connection: the hosted demo's weekly ping (ADR-022) must
        # count as database activity so the free Supabase project is not paused.
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        logger.exception("Health check could not connect to the database.")
        return Response({"status": "degraded", "database": "unavailable"}, status=503)
    body = {"status": "ok", "database": "ok"}
    if request.query_params.get("deep") == "1":
        model_ok = _model_reachable()
        body["model"] = "ok" if model_ok else "unavailable"
        if not model_ok:
            body["status"] = "degraded"
            if _model_check.get("reason"):
                body["model_detail"] = _model_check["reason"]  # e.g. "HTTP 401"; never the key
            return Response(body, status=503)
    return Response(body)


_MODEL_CHECK_TTL_S = 60
_model_check: dict = {"at": float("-inf"), "ok": False, "reason": ""}


def _model_reachable() -> bool:
    from dialogue.llm import get_client

    now = time.monotonic()
    if now - _model_check["at"] >= _MODEL_CHECK_TTL_S:
        client = get_client()
        ping = getattr(client, "ping", None)
        _model_check["ok"] = bool(ping()) if ping else True
        _model_check["reason"] = "" if _model_check["ok"] else getattr(client, "ping_error", "")
        _model_check["at"] = now
    return _model_check["ok"]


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
            # The model actually answering (Ollama on the laptop, Groq on the hosted demo).
            "dialogue_model": _model_label(),
            "free_text_scoring": settings.CERT_SIMILARITY.rsplit(".", 1)[-1],
            # Camera AR (ADR-016) and the languages whose Say it mode can score speech.
            "ar": settings.VISION_AR_ENABLED,
            "ar_say_languages": settings.AR_SAY_LANGUAGES if settings.VOICE_ASR_ENABLED else [],
            # False on the hosted demo: tags come only when the learner taps Scan (ADR-025).
            "ar_live_labels": settings.AR_LIVE_LABELS,
            # ADR-030: the web app can label objects on the device, without the server detector.
            "ar_on_device": settings.AR_ON_DEVICE,
            # Languages whose speech can be transcribed (the microphone is hidden for others).
            "speech_languages": settings.VOICE_ASR_LANGUAGES if settings.VOICE_ASR_ENABLED else [],
            # Live rooms (FR-LIVE-01, ADR-020) and Lotl's silence hint delay.
            "live_rooms": settings.LIVE_ROOMS_ENABLED,
            "live_hint_seconds": settings.LIVE_HINT_SECONDS,
        }
    )


def _model_label() -> str:
    from django.conf import settings

    from dialogue.llm import get_client

    label = getattr(get_client(), "label", None)
    return label() if label else settings.DIALOGUE_MODEL


@api_view(["GET"])
def languages_view(request):
    """The languages a learner can study, with their levels and phone voice (ADR-011).

    ``available`` is true when the language has seeded content to learn from and is offered
    (``OFFERED_LANGUAGES``; all four by default since 9 Dec).
    """
    from django.conf import settings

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
                    "available": pack.code in settings.OFFERED_LANGUAGES
                    and any(level in seeded for level in pack.levels),
                }
                for pack in languages.packs()
            ]
        }
    )
