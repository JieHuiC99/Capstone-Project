# Lotl hosted evaluator demo (ADR-022): one image runs the whole backend and serves the web app
# from the same origin. Built on the server by deploy/server/compose.yaml (context = project root).
#
# Inside: Ollama + Qwen2.5-1.5B, Django (gunicorn), the Node speech, vision and live-room services,
# and scripts/api-relay.mjs as the only port (8080, reached through Caddy for HTTPS).
# Postgres and Auth stay on Supabase.
FROM python:3.12-slim-bookworm

ARG NODE_VERSION=24.20.0
ARG OLLAMA_VERSION=0.40.19
ARG DIALOGUE_MODEL=qwen2.5:1.5b
# Public app settings baked into the web export (the same values the phone app already carries).
ARG EXPO_PUBLIC_SUPABASE_URL
ARG EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG EXPO_PUBLIC_API_BASE_URL

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl xz-utils zstd \
    && rm -rf /var/lib/apt/lists/*

# Node (official tarball, pinned to the laptop's version) and Ollama (official installer, pinned).
RUN curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
      | tar -xJ -C /usr/local --strip-components=1 \
    && node --version
RUN curl -fsSL https://ollama.com/install.sh | OLLAMA_VERSION="${OLLAMA_VERSION}" sh \
    && ollama --version

# Run as an unprivileged user with a writable home.
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    OLLAMA_MODELS=/home/user/.ollama/models \
    PYTHONUNBUFFERED=1
WORKDIR /home/user/app

# Python dependencies first (cached between builds when only code changes).
COPY --chown=user backend/requirements.txt backend/requirements-postgres.txt backend/requirements-deploy.txt backend/
RUN pip install --no-cache-dir --user -r backend/requirements.txt \
      -r backend/requirements-postgres.txt -r backend/requirements-deploy.txt

# Node services: pure JavaScript and WebAssembly; install scripts off, as on the laptop (ADR-006).
COPY --chown=user services/ services/
RUN cd services/asr && npm ci --ignore-scripts --no-audit --no-fund \
    && cd ../vision && npm ci --ignore-scripts --no-audit --no-fund \
    && cd ../realtime && npm ci --ignore-scripts --no-audit --no-fund

# Model weights go into the image (checksums verified by the fetch scripts), so a restart does
# not download anything.
COPY --chown=user backend/ backend/
RUN cd services/asr && node fetch-model.mjs \
    && cd ../vision && node fetch-model.mjs yolox-nano clip && node build-concepts.mjs
RUN (ollama serve > /tmp/ollama-build.log 2>&1 &) \
    && for i in $(seq 1 30); do curl -fs http://127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done \
    && ollama pull "${DIALOGUE_MODEL}"

# The web app: the same Expo code as the phone, exported as static files (one origin with the API).
# Metro needs about 3 GB of heap; on the 4 GB server the swap file covers the peak.
COPY --chown=user mobile/ mobile/
RUN cd mobile && npm ci --no-audit --no-fund \
    && NODE_OPTIONS=--max-old-space-size=3072 \
       EXPO_PUBLIC_SUPABASE_URL="${EXPO_PUBLIC_SUPABASE_URL}" \
       EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}" \
       EXPO_PUBLIC_API_BASE_URL="${EXPO_PUBLIC_API_BASE_URL}" \
       npx expo export --platform web \
    && rm -rf node_modules

COPY --chown=user scripts/ scripts/
COPY --chown=user deploy/server/start.sh deploy/server/start.sh
RUN cd backend && DJANGO_SECRET_KEY=build-only python manage.py collectstatic --noinput -v0

EXPOSE 8080
CMD ["bash", "deploy/server/start.sh"]
