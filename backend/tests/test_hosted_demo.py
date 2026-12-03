"""Hosted evaluator demo (NFR-ACCESS-01, ADR-022): settings and the keep-alive health check."""

import pytest
from django.conf import settings
from django.db import connection
from django.test.utils import CaptureQueriesContext


@pytest.mark.django_db
def test_NFR_ACCESS_01_health_runs_a_real_query(client):
    """The weekly ping must count as database activity, or free Supabase pauses the project."""
    with CaptureQueriesContext(connection) as queries:
        response = client.get("/api/health/")
    assert response.status_code == 200
    assert any("SELECT 1" in q["sql"] for q in queries.captured_queries)


def test_NFR_ACCESS_01_proxy_and_hsts_are_off_on_the_laptop():
    """Only the hosted container sets DJANGO_BEHIND_TLS_PROXY; local runs stay plain HTTP."""
    assert getattr(settings, "SECURE_PROXY_SSL_HEADER", None) is None
    assert getattr(settings, "SECURE_HSTS_SECONDS", 0) == 0
    assert settings.CSRF_TRUSTED_ORIGINS == []


@pytest.mark.django_db
def test_NFR_ACCESS_01_tunnel_hosts_are_accepted_only_in_tunnel_mode(client, settings):
    """demo.ps1 -Tunnel adds .trycloudflare.com and trusts Cloudflare's HTTPS header (ADR-022)."""
    host = "quiet-river-1234.trycloudflare.com"
    assert client.get("/api/health/", HTTP_HOST=host).status_code == 400  # default: refused

    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1", ".trycloudflare.com"]
    settings.SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    response = client.get("/api/health/", HTTP_HOST=host, HTTP_X_FORWARDED_PROTO="https")
    assert response.status_code == 200
    assert response.wsgi_request.is_secure()


class _Pinged:
    def __init__(self, ok, error=""):
        self.ok = ok
        self.ping_error = error

    def ping(self):
        return self.ok


@pytest.mark.django_db
def test_NFR_ACCESS_01_deep_health_reports_whether_the_model_answers(client, monkeypatch):
    """A monitor can tell "server up but AI down" from "server down" (hosted demo, ADR-023)."""
    from core import views
    from dialogue import llm

    monkeypatch.setattr(views, "_model_check", {"at": float("-inf"), "ok": False})
    monkeypatch.setattr(llm, "get_client", lambda: _Pinged(False))
    response = client.get("/api/health/?deep=1")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "ok", "model": "unavailable"}
    assert client.get("/api/health/").status_code == 200  # the plain check never asks the model

    monkeypatch.setattr(views, "_model_check", {"at": float("-inf"), "ok": False})
    monkeypatch.setattr(llm, "get_client", lambda: _Pinged(False, "HTTP 403"))
    assert client.get("/api/health/?deep=1").json()["model_detail"] == "HTTP 403"

    monkeypatch.setattr(views, "_model_check", {"at": float("-inf"), "ok": False})
    monkeypatch.setattr(llm, "get_client", lambda: _Pinged(True))
    response = client.get("/api/health/?deep=1")
    assert response.status_code == 200
    assert response.json()["model"] == "ok"


@pytest.mark.django_db
def test_NFR_ACCESS_01_features_name_the_model_that_answers(client_for, monkeypatch, settings):
    from dialogue import llm

    settings.GROQ_CHAT_MODEL = "chat-model"
    monkeypatch.setattr(llm, "get_client", lambda: llm.GroqClient())
    body = client_for("00000000-0000-0000-0000-000000000001").get("/api/features/").json()
    assert body["dialogue_model"] == "groq:chat-model"
