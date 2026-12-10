"""Django settings for the language-learning API.

Every deployment-specific or secret value is read from environment variables
(see .env.example). A local .env file is loaded for convenience, but real
environment variables always take precedence. Nothing secret is hard-coded.
"""

from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    CORS_ALLOWED_ORIGINS=(list, []),
)
# Values already set in the process environment are not overridden.
environ.Env.read_env(BASE_DIR / ".env")

# ---------------------------------------------------------------------------
# Core
# ---------------------------------------------------------------------------
SECRET_KEY = env("DJANGO_SECRET_KEY")  # required: startup fails if missing
DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "corsheaders",
    # Project
    "core",
    "accounts",
    "learning",
    "dialogue",
    "voice",
    "cert",
    "dashboard",
    "tutoring",
    "ar",
    "live",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",  # must precede CommonMiddleware
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
# DATABASE_URL points at Supabase Postgres through the session pooler (IPv4),
# e.g. postgresql://user:password@host:5432/postgres?sslmode=require
# Without it, a local SQLite file is used so the project still boots.
DATABASES = {
    "default": env.db("DATABASE_URL", default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}"),
}
DATABASES["default"]["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=60)

# 64-bit auto-increment primary keys for all app tables (see docs/adr/002).
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# Django admin users (developer only; app users authenticate with Supabase)
# ---------------------------------------------------------------------------
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ---------------------------------------------------------------------------
# Supabase Auth (access-token verification, docs/adr/001)
# ---------------------------------------------------------------------------
SUPABASE_URL = env("SUPABASE_URL", default="")
SUPABASE_JWT_AUDIENCE = env("SUPABASE_JWT_AUDIENCE", default="authenticated")
# Only for projects still on the legacy HS256 shared secret; empty otherwise.
SUPABASE_JWT_SECRET = env("SUPABASE_JWT_SECRET", default="")
# Backend-only secret key (sb_secret_...), used solely to delete Auth users
# (FR-PRIV-01). Never sent to the mobile app.
SUPABASE_SECRET_KEY = env("SUPABASE_SECRET_KEY", default="")

# ---------------------------------------------------------------------------
# FSRS revision (docs/adr/002)
# ---------------------------------------------------------------------------
# Fuzzing spreads due dates slightly so cards do not bunch on one day.
FSRS_ENABLE_FUZZING = env.bool("FSRS_ENABLE_FUZZING", default=True)
FSRS_NEW_CARDS_PER_DAY = env.int("FSRS_NEW_CARDS_PER_DAY", default=10)
# NFR-EVAL-02 controlled study: share of a consenting learner's new vocabulary cards that
# use the Leitner baseline instead of FSRS. 0 = off (default) until supervisor and ethics
# approval; 0.5 for the study. Only learners who ticked the retention-study consent item.
EVAL_SCHEDULER_SPLIT = env.float("EVAL_SCHEDULER_SPLIT", default=0.0)

# ---------------------------------------------------------------------------
# Dialogue model (docs/adr/003): a local Ollama server reached over HTTP
# ---------------------------------------------------------------------------
DIALOGUE_CLIENT = env("DIALOGUE_CLIENT", default="dialogue.llm.OllamaClient")
OLLAMA_URL = env("OLLAMA_URL", default="http://127.0.0.1:11434")
DIALOGUE_MODEL = env("DIALOGUE_MODEL", default="qwen2.5:1.5b")
# Certificate-tuned model per language (FR-CHAT-08, ADR-019), used only once `ollama create`
# has installed it; otherwise DIALOGUE_MODEL answers. "ja=lotl-jlpt,zh=lotl-hsk"; empty = none.
DIALOGUE_MODELS = {
    code.strip(): name.strip()
    for code, name in (
        pair.split("=", 1)
        for pair in env("DIALOGUE_MODELS", default="ja=lotl-jlpt").split(",")
        if "=" in pair
    )
    if code.strip() and name.strip()
}
DIALOGUE_MODELS_TTL_S = env.int("DIALOGUE_MODELS_TTL_S", default=60)  # re-check Ollama's list
DIALOGUE_MAX_TOKENS = env.int("DIALOGUE_MAX_TOKENS", default=64)
DIALOGUE_TIMEOUT_S = env.int("DIALOGUE_TIMEOUT_S", default=60)
DIALOGUE_KEEP_ALIVE = env("DIALOGUE_KEEP_ALIVE", default="30m")
# Context window sent with every request (RAM budget, ADR-018); demo.ps1 warms up with the same.
DIALOGUE_NUM_CTX = env.int("DIALOGUE_NUM_CTX", default=2048)
# Hosted evaluator demo (ADR-023): Groq's OpenAI-compatible API, used only when
# DIALOGUE_CLIENT=dialogue.llm.GroqClient and/or VOICE_ASR=voice.engines.GroqASR. The laptop
# setup never calls it. The key comes from the environment only; model names are checked
# against the account's model list when the demo is set up.
# Trimmed: a key pasted into a dashboard with a trailing space or newline breaks every call.
GROQ_API_KEY = env("GROQ_API_KEY", default="").strip()
GROQ_BASE_URL = env("GROQ_BASE_URL", default="https://api.groq.com/openai/v1")
# Groq retired the Llama 3.x models by 3 Dec 2026. Replies use Qwen (the same family as the
# local model); JSON checks use gpt-oss-20b, so each has its own per-model rate limit (L-65).
GROQ_CHAT_MODEL = env("GROQ_CHAT_MODEL", default="qwen/qwen3.8-27b")
GROQ_FAST_MODEL = env("GROQ_FAST_MODEL", default="openai/gpt-oss-20b")
# Both are reasoning models. "none" (Qwen) skips thinking; "low" (gpt-oss) keeps it short.
# Empty means the parameter is not sent. Thinking tokens count against max_tokens, so calls
# that allow thinking get GROQ_REASONING_HEADROOM extra tokens.
GROQ_CHAT_REASONING_EFFORT = env("GROQ_CHAT_REASONING_EFFORT", default="none")
GROQ_FAST_REASONING_EFFORT = env("GROQ_FAST_REASONING_EFFORT", default="low")
GROQ_REASONING_HEADROOM = env.int("GROQ_REASONING_HEADROOM", default=256)
GROQ_ASR_MODEL = env("GROQ_ASR_MODEL", default="whisper-large-v3")
GROQ_TIMEOUT_S = env.int("GROQ_TIMEOUT_S", default=30)
# One retry after a rate limit, only if Groq asks to wait no longer than this (seconds).
GROQ_RETRY_MAX_WAIT_S = env.float("GROQ_RETRY_MAX_WAIT_S", default=3.0)
# Let the model classify roleplay input that no authored pattern matches (off: see L-15).
ROLEPLAY_MODEL_FALLBACK = env.bool("ROLEPLAY_MODEL_FALLBACK", default=False)
# Level checker (FR-CHAT-07, ADR-019): replies must use the learner's level. Retries name the
# out-of-level words; then "fallback" uses an authored line and "gloss" keeps the reply glossed.
LEVEL_CHECK = env.bool("LEVEL_CHECK", default=True)
LEVEL_MAX_RETRIES = env.int("LEVEL_MAX_RETRIES", default=2)
LEVEL_ON_FAIL = env("LEVEL_ON_FAIL", default="fallback")

# NFR-PRIV-01: version of the in-app study consent (docs/uat/consent-form.md). Learners who
# have not agreed to this version see the consent screen; 0 switches the screen off.
# Off by default since 3 Dec 2026: UAT consent is collected on the signed form before the
# session instead (docs/uat/session-script.md). Set 1 to show the in-app screen again.
STUDY_CONSENT_VERSION = env.int("STUDY_CONSENT_VERSION", default=0)

# ---------------------------------------------------------------------------
# Voice (docs/adr/003, 005). The real engines need requirements-voice.txt.
# ---------------------------------------------------------------------------
# Off by default (ADR-006): the speech models need unsigned native libraries that
# Windows Smart App Control can block. The app hides the microphone when off and
# speaks replies with the phone's own text-to-speech instead.
VOICE_ASR_ENABLED = env.bool("VOICE_ASR_ENABLED", default=False)
VOICE_SERVER_TTS_ENABLED = env.bool("VOICE_SERVER_TTS_ENABLED", default=False)
# Default: the local ASR service (services/asr, WebAssembly, ADR-008). The in-process
# engines (voice.engines.FFmpegDecoder / WhisperASR) need requirements-voice.txt.
VOICE_DECODER = env("VOICE_DECODER", default="voice.engines.ServiceDecoder")
VOICE_ASR = env("VOICE_ASR", default="voice.engines.ServiceASR")
VOICE_ASR_URL = env("VOICE_ASR_URL", default="http://127.0.0.1:8002")
# Whisper languages the ASR engine accepts per request (services/asr LANGUAGES; L-27). The
# hosted demo's Groq Whisper also takes Korean and English (VOICE_ASR_LANGUAGES=ja,zh,ko,en).
VOICE_ASR_LANGUAGES = env.list("VOICE_ASR_LANGUAGES", default=["ja", "zh"])
VOICE_TTS = env("VOICE_TTS", default="voice.engines.PiperTTS")
# Camera AR (ADR-016, FR-AR-01..03): off by default. The detector is the local service
# services/vision (WebAssembly, localhost only); frames are never stored (NFR-PRIV-02).
VISION_AR_ENABLED = env.bool("VISION_AR_ENABLED", default=False)
VISION_URL = env("VISION_URL", default="http://127.0.0.1:8003")
VISION_DETECTOR = env("VISION_DETECTOR", default="ar.engines.ServiceDetector")
# Hosted demo (ADR-025): ar.engines.GroqVisionDetector sends each frame once to this model.
GROQ_VISION_MODEL = env("GROQ_VISION_MODEL", default="qwen/qwen3.8-27b")
# True: label the camera view about once a second. False (hosted demo): label only when the
# learner taps Scan, because each frame costs about 2,000 of Groq's 7,000 tokens a minute.
AR_LIVE_LABELS = env.bool("AR_LIVE_LABELS", default=True)
# ADR-030: the web app detects objects in the learner's browser (MediaPipe, no frame leaves the
# device), so its word list and Save to cards work even when the server has no detector.
AR_ON_DEVICE = env.bool("AR_ON_DEVICE", default=True)
AR_MAX_FRAME_BYTES = env.int("AR_MAX_FRAME_BYTES", default=500_000)
AR_MIN_SCORE = env.float("AR_MIN_SCORE", default=0.4)  # tag threshold (photo spike, ADR-016)
TURN_RATE = env("TURN_RATE", default="30/min")  # per-user model turns (core/throttling.py)
AR_RATE = env("AR_RATE", default="90/min")  # per-user frame limit (~1 fps plus slack)
AR_SEEN_SECONDS = 30  # a hunt "found" counts only if the object was detected this recently
# Say it to catch it (FR-AR-03): packs whose speech the ASR engine can transcribe.
AR_SAY_LANGUAGES = env.list("AR_SAY_LANGUAGES", default=["ja", "zh"])
# Live rooms (FR-LIVE-01..04, ADR-020): off by default. Django stores everything; the
# localhost realtime service (services/realtime) only fans messages out.
LIVE_ROOMS_ENABLED = env.bool("LIVE_ROOMS_ENABLED", default=False)
# The courses learners can pick. All four packs are offered (9 Dec); a deployment can list fewer
# to hide a course without removing its content.
OFFERED_LANGUAGES = env.list("OFFERED_LANGUAGES", default=["ja", "ko", "zh", "en"])
LIVE_CODE_MINUTES = env.int("LIVE_CODE_MINUTES", default=15)  # a waiting room's code expires
LIVE_HINT_SECONDS = env.int("LIVE_HINT_SECONDS", default=20)  # silence before Lotl's hint
# Model grammar suggestions in rooms (ADR-004). Off: rules only, so delivery never waits.
LIVE_GRAMMAR_LLM = env.bool("LIVE_GRAMMAR_LLM", default=False)
LIVE_RETENTION_DAYS = env.int("LIVE_RETENTION_DAYS", default=30)  # purge_live (NFR-PRIV-03)
WHISPER_MODEL = env("WHISPER_MODEL", default="openai/whisper-base")
PIPER_REPO = "rhasspy/piper-voices"
PIPER_VOICE = env("PIPER_VOICE", default="ja/ja_JP/hi_fi_captain/medium/ja_JP-hi_fi_captain-medium")
VOICE_TORCH_THREADS = env.int("VOICE_TORCH_THREADS", default=4)
VOICE_MAX_UPLOAD_BYTES = env.int("VOICE_MAX_UPLOAD_BYTES", default=2_000_000)
VOICE_MIN_SECONDS = 0.3
VOICE_MAX_SECONDS = env.int("VOICE_MAX_SECONDS", default=15)
# Reply audio is learner data: kept outside the repository and deleted after this period.
VOICE_MEDIA_ROOT = env(
    "VOICE_MEDIA_ROOT", default=str(Path.home() / ".capstone-project" / "voice-media")
)
VOICE_REPLY_RETENTION_HOURS = env.int("VOICE_REPLY_RETENTION_HOURS", default=24)
# Mock tests: free-text similarity (FR-CERT-02). Thresholds are provisional until
# calibrated against human judgements (eval/cert_similarity.py).
# Pure-Python kana similarity by default (ADR-006); set to
# cert.similarity.HybridSimilarity to use the Japanese BERT model (needs requirements-voice).
CERT_SIMILARITY = env("CERT_SIMILARITY", default="cert.similarity.KanaSimilarity")
CERT_BERT_MODEL = env("CERT_BERT_MODEL", default="sonoisa/sentence-bert-base-ja-mean-tokens-v2")
CERT_FULL_CREDIT = env.float("CERT_FULL_CREDIT", default=0.85)
CERT_HALF_CREDIT = env.float("CERT_HALF_CREDIT", default=0.70)
# Load the voice models when runserver starts, so the first spoken turn is not a cold start.
VOICE_WARMUP = env.bool("VOICE_WARMUP", default=True)  # only acts when ASR/TTS are enabled

# ---------------------------------------------------------------------------
# Django REST Framework
# ---------------------------------------------------------------------------
# Secure by default: every endpoint requires a verified Supabase access token
# unless a view explicitly opts out (only the health check does).
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["accounts.authentication.SupabaseJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "UNAUTHENTICATED_USER": None,
}
if DEBUG:
    REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"].append(
        "rest_framework.renderers.BrowsableAPIRenderer"
    )

# ---------------------------------------------------------------------------
# CORS: development only. Native mobile apps are not subject to CORS; this is
# needed only when running the Expo app in a web browser.
# ---------------------------------------------------------------------------
CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS") if DEBUG else []

# ---------------------------------------------------------------------------
# Security hardening outside development
# ---------------------------------------------------------------------------
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True

# Hosted evaluator demo (ADR-022): the app is served over HTTPS by the host's proxy, which
# forwards plain HTTP to the container. Off by default, so the laptop setup is unchanged.
CSRF_TRUSTED_ORIGINS = env.list("DJANGO_CSRF_TRUSTED_ORIGINS", default=[])
if env.bool("DJANGO_BEHIND_TLS_PROXY", default=False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 86400  # this host only; no subdomains, no preload

# ---------------------------------------------------------------------------
# Internationalisation and time
# ---------------------------------------------------------------------------
LANGUAGE_CODE = "en-us"
# Store and compute all timestamps in UTC; py-fsrs requires timezone-aware UTC.
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

# ---------------------------------------------------------------------------
# Static files
# ---------------------------------------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# ---------------------------------------------------------------------------
# Logging: project apps log to the console (never tokens or secrets)
# ---------------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {
        "accounts": {"handlers": ["console"], "level": "INFO"},
        "core": {"handlers": ["console"], "level": "INFO"},
        "learning": {"handlers": ["console"], "level": "INFO"},
        "dialogue": {"handlers": ["console"], "level": "INFO"},
        "voice": {"handlers": ["console"], "level": "INFO"},
        "ar": {"handlers": ["console"], "level": "INFO"},
    },
}
