"""Shared test fixtures.

Access tokens are signed locally with a throwaway P-256 key (ES256, the
algorithm Supabase uses), and the JWKS fetch is stubbed to return its public
key, so no test ever contacts Supabase. Signing uses pure-Python ``ecdsa``
(ADR-006), matching the verifier.
"""

import base64
import hashlib
import json
import time
import uuid

import ecdsa
import ecdsa.util
import jwt
import pytest
from rest_framework.test import APIClient

from accounts import authentication

TEST_ISSUER = "https://test-project.supabase.co/auth/v1"
TEST_KID = "test-key"


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def public_jwk(key: ecdsa.SigningKey, kid: str = TEST_KID) -> dict:
    point = key.get_verifying_key().to_string()  # x || y, 32 bytes each
    return {"kty": "EC", "crv": "P-256", "alg": "ES256", "kid": kid,
            "x": _b64(point[:32]), "y": _b64(point[32:])}  # fmt: skip


def sign_es256(claims: dict, key: ecdsa.SigningKey, kid: str = TEST_KID) -> str:
    """Build a compact JWS exactly as Supabase does: header.payload.base64url(r || s)."""
    header = _b64(json.dumps({"alg": "ES256", "typ": "JWT", "kid": kid}).encode())
    payload = _b64(json.dumps(claims).encode())
    signature = key.sign_deterministic(
        f"{header}.{payload}".encode(), hashfunc=hashlib.sha256,
        sigencode=ecdsa.util.sigencode_string,
    )  # fmt: skip
    return f"{header}.{payload}.{_b64(signature)}"


@pytest.fixture(scope="session")
def signing_key():
    return ecdsa.SigningKey.generate(curve=ecdsa.NIST256p)


@pytest.fixture(scope="session")
def attacker_key():
    return ecdsa.SigningKey.generate(curve=ecdsa.NIST256p)


@pytest.fixture(autouse=True)
def stub_jwks(monkeypatch, signing_key):
    """Serve the test public key instead of fetching Supabase's JWKS."""
    authentication.reset_jwks_cache()
    monkeypatch.setattr(authentication, "fetch_jwks", lambda: {TEST_KID: public_jwk(signing_key)})
    yield
    authentication.reset_jwks_cache()


@pytest.fixture
def make_token(signing_key):
    """Build a Supabase-style access token; override or omit claims per test."""

    def _make(user_id=None, *, key=None, algorithm="ES256", omit=(), kid=TEST_KID, **overrides):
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
        if algorithm == "ES256":
            return sign_es256(claims, key or signing_key, kid=kid)
        return jwt.encode(claims, key, algorithm=algorithm, headers={"kid": kid})

    return _make


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def client_for_claims(make_token):
    """An API client whose token has the given claims overridden or omitted (e.g. a guest)."""

    def _client(user_id, *, omit=(), **claims):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {make_token(user_id, omit=omit, **claims)}")
        return client

    return _client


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
    from dialogue.llm import forget_installed, get_client

    get_client.cache_clear()
    forget_installed()  # the list of installed models is cached per process (FR-CHAT-08)
    client = get_client()
    yield client
    get_client.cache_clear()
    forget_installed()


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
