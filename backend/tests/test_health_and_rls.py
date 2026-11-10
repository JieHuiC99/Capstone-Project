"""Health endpoint (NFR-MAINT-01) and database hardening (NFR-SEC-03)."""

import pytest
from django.core.management import call_command
from django.db import connection

from core.security import harden_public_schema, tables_without_rls

pytestmark = pytest.mark.django_db

requires_postgres = pytest.mark.skipif(
    connection.vendor != "postgresql",
    reason="Row-level security exists only on PostgreSQL (runs in CI).",
)


def test_NFR_MAINT_01_health_endpoint_is_public(api_client):
    response = api_client.get("/api/health/")
    assert response.status_code == 200
    assert response.data == {"status": "ok", "database": "ok"}


@requires_postgres
def test_NFR_SEC_03_rls_enabled_on_all_public_tables():
    # The post_migrate hook ran while the test database was being migrated.
    assert tables_without_rls(connection) == []


@requires_postgres
def test_NFR_SEC_03_hardening_is_idempotent():
    assert harden_public_schema(connection) == []  # nothing left to change
    call_command("check_rls")  # raises CommandError if any table is exposed


@pytest.mark.django_db
def test_NFR_COST_01_features_endpoint_reports_switched_off_voice(client_for, settings):
    """ADR-006: the app learns which features this server offers, without loading models."""
    import sys
    import uuid

    settings.VOICE_ASR_ENABLED = False
    settings.VOICE_SERVER_TTS_ENABLED = False
    settings.CERT_SIMILARITY = "cert.similarity.KanaSimilarity"
    data = client_for(uuid.uuid4()).get("/api/features/").data
    assert data["speech_input"] is False and data["server_speech"] is False
    assert data["free_text_scoring"] == "KanaSimilarity"
    assert "torch" not in sys.modules


@pytest.mark.django_db
def test_FR_VOICE_01_voice_endpoints_refuse_when_switched_off(client_for, settings):
    import uuid

    settings.VOICE_ASR_ENABLED = False
    settings.VOICE_SERVER_TTS_ENABLED = False
    client = client_for(uuid.uuid4())
    assert client.post("/api/voice/practice/", {}, format="multipart").status_code == 503
    assert client.get("/api/voice/sentences/1/audio/").status_code == 503
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    response = client.post(f"/api/conversations/{cid}/voice/", {}, format="multipart")
    assert response.status_code == 503 and response.data["code"] == "voice_unavailable"
