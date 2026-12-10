"""The Django API as a Vercel Python function (ADR-031: Vercel replaces Render).

vercel.json rewrites /api/* here; Django sees the original path. The hosted engines are the
same ones deploy/render/start.sh used to set: Groq for the chat model, speech recognition and
the server AR fallback; the browser's own WAV is decoded in Python (no audio service). Secrets
(DJANGO_SECRET_KEY, DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY, GROQ_API_KEY) come from
the Vercel project's environment variables, never from this file.
"""

import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))

HOSTED = {
    "DJANGO_SETTINGS_MODULE": "config.settings",
    "DJANGO_ALLOWED_HOSTS": ".vercel.app,localhost,127.0.0.1",
    "DJANGO_CSRF_TRUSTED_ORIGINS": "https://*.vercel.app",
    "DJANGO_BEHIND_TLS_PROXY": "true",
    # A function instance may be frozen between requests: never keep a database connection.
    "DB_CONN_MAX_AGE": "0",
    "DIALOGUE_CLIENT": "dialogue.llm.GroqClient",
    "LEVEL_MAX_RETRIES": "1",
    "VOICE_ASR": "voice.engines.GroqASR",
    "VOICE_DECODER": "voice.engines.WavDecoder",
    "VOICE_ASR_ENABLED": "true",
    "VOICE_ASR_LANGUAGES": "ja,zh,ko,en",
    "AR_SAY_LANGUAGES": "ja,zh,ko,en",
    "VISION_AR_ENABLED": "true",
    "VISION_DETECTOR": "ar.engines.GroqVisionDetector",
    "AR_LIVE_LABELS": "false",
    "AR_RATE": "8/min",
    "AR_ON_DEVICE": "true",
    "LIVE_ROOMS_ENABLED": "true",
    "VOICE_MEDIA_ROOT": "/tmp/voice-media",
}
for key, value in HOSTED.items():
    os.environ.setdefault(key, value)

from django.core.wsgi import get_wsgi_application  # noqa: E402

app = application = get_wsgi_application()
