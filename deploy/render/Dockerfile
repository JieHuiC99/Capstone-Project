# Lotl hosted evaluator demo on Render's free web service (ADR-023): no local models.
# Chat, roleplay, grammar and speech-to-text use Groq through the existing engine settings;
# the speech service only decodes uploads (its Whisper model is never loaded); the web app is
# prebuilt by .github/workflows/deploy-render.yml (Metro needs more memory than this builder).
# Built from the `render-deploy` branch, whose root is the project root.
FROM python:3.12-slim-bookworm

ARG NODE_VERSION=24.20.0

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl xz-utils \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
       | tar -xJ -C /usr/local --strip-components=1 \
    && node --version

RUN useradd -m -u 1000 app
USER app
ENV HOME=/home/app PATH=/home/app/.local/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /home/app/lotl

COPY --chown=app backend/requirements.txt backend/requirements-postgres.txt backend/requirements-deploy.txt backend/
RUN pip install --no-cache-dir --user -r backend/requirements.txt \
      -r backend/requirements-postgres.txt -r backend/requirements-deploy.txt

# Only the decoder (services/asr) and live rooms (services/realtime); install scripts off (ADR-006).
COPY --chown=app services/ services/
RUN cd services/asr && npm ci --ignore-scripts --no-audit --no-fund --omit=dev \
    && cd ../realtime && npm ci --ignore-scripts --no-audit --no-fund --omit=dev

COPY --chown=app backend/ backend/
COPY --chown=app scripts/ scripts/
COPY --chown=app mobile/dist/ mobile/dist/
COPY --chown=app deploy/render/start.sh deploy/render/start.sh
RUN test -f mobile/dist/index.html \
    && cd backend && DJANGO_SECRET_KEY=build-only python manage.py collectstatic --noinput -v0

CMD ["bash", "deploy/render/start.sh"]
