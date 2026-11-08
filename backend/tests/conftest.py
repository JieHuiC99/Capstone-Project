"""Shared test fixtures.

Access tokens are signed locally with a throwaway P-256 key (ES256, the
algorithm Supabase recommends), and the JWKS lookup is stubbed to return its
public key, so no test ever contacts Supabase.
"""

import time
import uuid
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from rest_framework.test import APIClient

from accounts import authentication

TEST_ISSUER = "https://test-project.supabase.co/auth/v1"


@pytest.fixture(scope="session")
def signing_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="session")
def attacker_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(autouse=True)
def stub_jwks(monkeypatch, signing_key):
    """Serve the test public key instead of fetching Supabase's JWKS."""
    client = SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key=signing_key.public_key())
    )
    monkeypatch.setattr(authentication, "get_jwks_client", lambda: client)


@pytest.fixture
def make_token(signing_key):
    """Build a Supabase-style access token; override or omit claims per test."""

    def _make(user_id=None, *, key=None, algorithm="ES256", omit=(), **overrides):
        now = int(time.time())
        claims = {
            "sub": str(user_id or uuid.uuid4()),
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": now,
            "exp": now + 3600,
            "email": "learner@example.com",
            "role": "authenticated",
        }
        claims.update(overrides)
        for name in omit:
            claims.pop(name, None)
        return jwt.encode(
            claims, key or signing_key, algorithm=algorithm, headers={"kid": "test-key"}
        )

    return _make


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def client_for(make_token):
    """An API client authenticated as the given Supabase user id."""

    def _client(user_id):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {make_token(user_id)}")
        return client

    return _client


@pytest.fixture(autouse=True)
def fake_llm():
    """A fresh FakeClient per test (the test settings select it; see dialogue/llm.py)."""
    from dialogue.llm import get_client

    get_client.cache_clear()
    client = get_client()
    yield client
    get_client.cache_clear()


@pytest.fixture(autouse=True)
def voice_sandbox(settings, tmp_path):
    """Fresh fake voice engines and a temporary media folder for each test."""
    from voice import engines

    settings.VOICE_MEDIA_ROOT = str(tmp_path / "voice-media")
    engines.reset_engines()
    yield
    engines.reset_engines()


@pytest.fixture
def fake_asr():
    from voice import engines

    return engines.asr()
