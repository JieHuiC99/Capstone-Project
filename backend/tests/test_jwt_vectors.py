"""Shared token vectors: Django and services/realtime must agree on every case (ADR-020).

services/realtime/test/jwt.test.mjs runs the same file through the Node verifier.
"""

import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import jwt.api_jwt
import pytest

from accounts import authentication

DATA = json.loads((Path(__file__).parent / "data" / "jwt_vectors.json").read_text("utf-8"))


def accepted(token: str) -> bool:
    try:
        claims = authentication.verify_access_token(token)
        UUID(claims["sub"])  # SupabaseJWTAuthentication's last check
    except Exception:  # noqa: BLE001 - any refusal counts as "not accepted"
        return False
    return True


@pytest.mark.parametrize("vector", DATA["vectors"], ids=lambda v: v["name"])
def test_NFR_SEC_01_shared_jwt_vectors(vector, settings, monkeypatch):
    settings.SUPABASE_URL = DATA["issuer_base"]
    settings.SUPABASE_JWT_AUDIENCE = DATA["audience"]
    settings.SUPABASE_JWT_SECRET = vector["hs_secret"]
    jwks = {k["kid"]: k for k in DATA["jwks"]}
    authentication.reset_jwks_cache()
    monkeypatch.setattr(authentication, "fetch_jwks", lambda: jwks)

    class Frozen(datetime):  # PyJWT reads the clock through datetime.now
        @classmethod
        def now(cls, tz=None):
            return datetime.fromtimestamp(DATA["now"], tz or UTC)

    monkeypatch.setattr(jwt.api_jwt, "datetime", Frozen)
    assert accepted(vector["token"]) is vector["valid"]
