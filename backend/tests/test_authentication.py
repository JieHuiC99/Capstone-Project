"""NFR-SEC-01: every request's Supabase access token is verified (ADR-001)."""

import base64
import json
import time
import uuid

import pytest

pytestmark = pytest.mark.django_db

ME_URL = "/api/me/"
HS256_SECRET = "legacy-test-secret-that-is-at-least-32-bytes-long"


def _get_me(api_client, token):
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return api_client.get(ME_URL)


def _unsigned_token(claims: dict) -> str:
    def b64(data: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()

    return f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64(claims)}."


def test_NFR_SEC_01_valid_es256_token_accepted(api_client, make_token):
    user_id = uuid.uuid4()
    response = _get_me(api_client, make_token(user_id))
    assert response.status_code == 200
    assert response.data["user_id"] == str(user_id)


def test_NFR_SEC_01_valid_hs256_token_accepted_when_legacy_secret_configured(
    api_client, make_token, settings
):
    settings.SUPABASE_JWT_SECRET = HS256_SECRET
    token = make_token(key=HS256_SECRET, algorithm="HS256")
    assert _get_me(api_client, token).status_code == 200


def test_NFR_SEC_01_missing_token_rejected_with_401(api_client):
    response = api_client.get(ME_URL)
    assert response.status_code == 401
    assert response["WWW-Authenticate"].startswith("Bearer")


def test_NFR_SEC_01_malformed_token_rejected(api_client):
    assert _get_me(api_client, "not-a-jwt").status_code == 401


def test_NFR_SEC_01_expired_token_rejected(api_client, make_token):
    an_hour_ago = int(time.time()) - 3600
    token = make_token(iat=an_hour_ago - 3600, exp=an_hour_ago)
    assert _get_me(api_client, token).status_code == 401


def test_NFR_SEC_01_forged_signature_rejected(api_client, make_token, attacker_key):
    # Correct claims, but signed with a key that is not in the project's JWKS.
    assert _get_me(api_client, make_token(key=attacker_key)).status_code == 401


def test_NFR_SEC_01_wrong_audience_rejected(api_client, make_token):
    assert _get_me(api_client, make_token(aud="anon")).status_code == 401


def test_NFR_SEC_01_wrong_issuer_rejected(api_client, make_token):
    token = make_token(iss="https://another-project.supabase.co/auth/v1")
    assert _get_me(api_client, token).status_code == 401


def test_NFR_SEC_01_unsigned_alg_none_token_rejected(api_client):
    now = int(time.time())
    claims = {
        "sub": str(uuid.uuid4()),
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": now + 3600,
    }
    assert _get_me(api_client, _unsigned_token(claims)).status_code == 401


def test_NFR_SEC_01_hs256_rejected_when_no_legacy_secret(api_client, make_token):
    # Guards against algorithm confusion: HS256 is refused unless explicitly enabled.
    token = make_token(key=HS256_SECRET, algorithm="HS256")
    assert _get_me(api_client, token).status_code == 401


def test_NFR_SEC_01_token_without_subject_rejected(api_client, make_token):
    assert _get_me(api_client, make_token(omit=("sub",))).status_code == 401


def test_NFR_SEC_01_non_uuid_subject_rejected(api_client, make_token):
    assert _get_me(api_client, make_token(sub="not-a-uuid")).status_code == 401
