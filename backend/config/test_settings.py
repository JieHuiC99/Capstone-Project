"""Settings for the test suite.

Tests must never touch the Supabase database. The database is always rebuilt
from TEST_DATABASE_URL: a disposable PostgreSQL service in CI, and in-memory
SQLite locally when the variable is unset.
"""

import os

from django.core.exceptions import ImproperlyConfigured

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-insecure-key")

from .settings import *  # noqa: E402
from .settings import env  # noqa: E402

DATABASES = {"default": env.db("TEST_DATABASE_URL", default="sqlite://:memory:")}

if "supabase" in str(DATABASES["default"].get("HOST", "")):
    raise ImproperlyConfigured("Tests must not run against the Supabase database.")

# Tokens in tests are signed locally; the JWKS lookup is stubbed (tests/conftest.py).
SUPABASE_URL = "https://test-project.supabase.co"
SUPABASE_JWT_AUDIENCE = "authenticated"
SUPABASE_JWT_SECRET = ""

# Deterministic schedules so stored state can be compared with py-fsrs exactly.
FSRS_ENABLE_FUZZING = False
FSRS_NEW_CARDS_PER_DAY = 10
EVAL_SCHEDULER_SPLIT = 0.0

# Fast hashing for any test that creates Django admin users.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

# Tests never call a real model; FakeClient returns fixed Japanese replies.
DIALOGUE_CLIENT = "dialogue.llm.FakeClient"
# High enough that no ordinary test meets it (one test lowers it on purpose).
TURN_RATE = "10000/min"
# Tests exercise every language pack.
OFFERED_LANGUAGES = ["ja", "ko", "zh", "en"]

# Tests never load ML models or FFmpeg; fakes stand in (voice/engines.py).
VOICE_DECODER = "voice.engines.FakeDecoder"
VOICE_ASR = "voice.engines.FakeASR"
VOICE_TTS = "voice.engines.FakeTTS"
SUPABASE_SECRET_KEY = "sb_secret_test_only"
VOICE_WARMUP = False
CERT_SIMILARITY = "cert.similarity.KanaSimilarity"
# The voice tests exercise the pipeline with fakes, so both are switched on here.
VOICE_ASR_ENABLED = True
VOICE_SERVER_TTS_ENABLED = True
# Camera AR with a fake detector (ar/engines.py); tests switch it off where needed.
VISION_AR_ENABLED = True
VISION_DETECTOR = "ar.engines.FakeDetector"
# Live rooms on in tests; tests switch the flag off where needed.
LIVE_ROOMS_ENABLED = True
