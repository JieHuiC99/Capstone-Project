import logging
import os
import sys
import threading

from django.apps import AppConfig

logger = logging.getLogger(__name__)


def should_warm_up(argv: list[str], environ) -> bool:
    """Warm up only in the process that actually serves requests.

    With the autoreloader, ``runserver`` starts a watcher process and a child
    (RUN_MAIN=true) that serves; loading the models in both would put two copies
    of Whisper in 7.7 GB of RAM (ADR-005).
    """
    if "runserver" not in argv:
        return False
    return "--noreload" in argv or environ.get("RUN_MAIN") == "true"


def warm_up() -> None:
    """Load the decoder, ASR and TTS and synthesise once, so the first turn is fast."""
    from . import engines

    try:
        engines.decoder()
        engines.asr()
        engines.synthesize("こんにちは。")
        logger.info("Voice engines loaded and warm.")
    except Exception as exc:  # voice is optional: the rest of the API still works
        logger.warning("Voice warm-up skipped: %s", exc)


class VoiceConfig(AppConfig):
    name = "voice"
    verbose_name = "Voice practice"

    def ready(self):
        from django.conf import settings

        voice_on = settings.VOICE_ASR_ENABLED or settings.VOICE_SERVER_TTS_ENABLED
        if voice_on and settings.VOICE_WARMUP and should_warm_up(sys.argv, os.environ):
            threading.Thread(target=warm_up, name="voice-warmup", daemon=True).start()
