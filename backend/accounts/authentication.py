"""Authenticate API requests with Supabase Auth access tokens.

The mobile app signs in with Supabase Auth and sends the access token as
``Authorization: Bearer <token>``. Every token is verified here before any
view runs (docs/adr/001-identity-and-authorization.md, NFR-SEC-01):

* signature: the project's ES256 key from its JWKS endpoint, chosen by the
  token's ``kid`` and checked with pure-Python ``ecdsa`` (ADR-006: no native
  code, so Windows Smart App Control cannot block it); or the legacy HS256
  secret, accepted only when it is configured on the server;
* a fixed algorithm allow-list (never ``none``, never "whatever the token says");
* ``exp``, ``aud`` and ``iss`` claims, and a ``sub`` that is a valid UUID.

The caller is identified purely by the verified ``sub`` claim. The only
database access is one primary-key lookup that rejects tokens of deleted
accounts (FR-PRIV-01), which would otherwise stay valid until they expire.
"""

import base64
import hashlib
import logging
import time
from dataclasses import dataclass, field
from uuid import UUID

import ecdsa
import ecdsa.util
import jwt
import requests
from django.conf import settings
from rest_framework import authentication, exceptions

logger = logging.getLogger(__name__)

ES256 = "ES256"
LEGACY_ALGORITHM = "HS256"
CLOCK_LEEWAY_SECONDS = 10
JWKS_TIMEOUT_SECONDS = 5
JWKS_CACHE_SECONDS = 600
REQUIRED_CLAIMS = ["exp", "sub", "aud", "iss"]

_signing_method_logged = False
_jwks_cache: dict = {"keys": {}, "fetched": 0.0}


@dataclass(frozen=True)
class SupabaseUser:
    """The authenticated caller, built only from verified token claims."""

    id: UUID
    email: str | None = None
    is_authenticated: bool = field(default=True, init=False)
    is_anonymous: bool = field(default=False, init=False)

    @property
    def pk(self) -> UUID:
        return self.id


class AuthServiceUnavailable(exceptions.APIException):
    status_code = 503
    default_detail = "Authentication service temporarily unavailable."
    default_code = "auth_unavailable"


class JWKSUnavailable(Exception):
    """The project's JWKS endpoint could not be reached."""


def expected_issuer() -> str:
    return f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"


def fetch_jwks() -> dict[str, dict]:
    """The project's public signing keys, by ``kid`` (one HTTPS request; no native code)."""
    try:
        response = requests.get(
            f"{expected_issuer()}/.well-known/jwks.json", timeout=JWKS_TIMEOUT_SECONDS
        )
        response.raise_for_status()
        keys = response.json().get("keys", [])
    except (requests.RequestException, ValueError) as exc:
        raise JWKSUnavailable(str(exc)) from exc
    return {key["kid"]: key for key in keys if "kid" in key}


def _jwk_for(kid: str | None) -> dict:
    """The cached public key for ``kid``; refetches once for an unknown kid (key rotation)."""
    now = time.monotonic()
    stale = now - _jwks_cache["fetched"] > JWKS_CACHE_SECONDS
    if stale or kid not in _jwks_cache["keys"]:
        _jwks_cache["keys"] = fetch_jwks()
        _jwks_cache["fetched"] = now
    key = _jwks_cache["keys"].get(kid)
    if key is None:
        raise jwt.InvalidTokenError("No matching signing key.")
    return key


def reset_jwks_cache() -> None:
    _jwks_cache.update(keys={}, fetched=0.0)


def _b64url(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def verify_es256_signature(token: str, jwk: dict) -> None:
    """Check a JWS ES256 signature with pure-Python ``ecdsa`` (ADR-006).

    JWS encodes the ECDSA signature as the raw 64-byte concatenation r || s over
    ``base64url(header) "." base64url(payload)``, hashed with SHA-256 (RFC 7518 3.4).
    """
    if jwk.get("kty") != "EC" or jwk.get("crv") != "P-256":
        raise jwt.InvalidTokenError("Signing key is not a P-256 EC key.")
    try:
        header_b64, payload_b64, signature_b64 = token.split(".")
        public = ecdsa.VerifyingKey.from_string(
            _b64url(jwk["x"]) + _b64url(jwk["y"]), curve=ecdsa.NIST256p, hashfunc=hashlib.sha256
        )
        signature = _b64url(signature_b64)
        if len(signature) != 64:
            raise jwt.InvalidSignatureError("Malformed ES256 signature.")
        public.verify(
            signature,
            f"{header_b64}.{payload_b64}".encode("ascii"),
            hashfunc=hashlib.sha256,
            sigdecode=ecdsa.util.sigdecode_string,
        )
    except (ecdsa.BadSignatureError, ecdsa.MalformedPointError, ValueError, KeyError) as exc:
        raise jwt.InvalidSignatureError("Signature verification failed.") from exc


def verify_access_token(token: str) -> dict:
    """Return the token's claims if, and only if, every check passes."""
    header = jwt.get_unverified_header(token)
    algorithm = header.get("alg")
    common = {
        "audience": settings.SUPABASE_JWT_AUDIENCE,
        "issuer": expected_issuer(),
        "leeway": CLOCK_LEEWAY_SECONDS,
    }
    if algorithm == ES256:
        verify_es256_signature(token, _jwk_for(header.get("kid")))
        # The signature is verified above; PyJWT then checks every claim. Each
        # check is switched on explicitly, because disabling signature
        # verification would otherwise disable them by default.
        return jwt.decode(
            token,
            algorithms=[ES256],
            options={
                "verify_signature": False,
                "verify_exp": True,
                "verify_nbf": True,
                "verify_iat": True,
                "verify_aud": True,
                "verify_iss": True,
                "require": REQUIRED_CLAIMS,
            },
            **common,
        )
    if algorithm == LEGACY_ALGORITHM and settings.SUPABASE_JWT_SECRET:
        return jwt.decode(
            token,
            key=settings.SUPABASE_JWT_SECRET,
            algorithms=[LEGACY_ALGORITHM],
            options={"require": REQUIRED_CLAIMS},
            **common,
        )
    # Includes "none", RS256 and HS256 without a configured secret: a fixed allow-list
    # blocks algorithm-confusion attacks (e.g. a public key used as an HMAC secret).
    raise jwt.InvalidAlgorithmError(f"Algorithm {algorithm!r} is not accepted.")


def _note_signing_method(token: str) -> None:
    """In development, log once which algorithm and key verified a real token."""
    global _signing_method_logged
    if settings.DEBUG and not _signing_method_logged:
        header = jwt.get_unverified_header(token)
        logger.info(
            "Verified a Supabase access token: alg=%s kid=%s aud=%s",
            header.get("alg"),
            header.get("kid"),
            settings.SUPABASE_JWT_AUDIENCE,
        )
        _signing_method_logged = True


class SupabaseJWTAuthentication(authentication.BaseAuthentication):
    keyword = "Bearer"

    def authenticate(self, request):
        parts = authentication.get_authorization_header(request).split()
        if not parts or parts[0].lower() != self.keyword.lower().encode():
            return None  # no credentials: permission classes decide (401 for private views)
        if len(parts) != 2:
            raise exceptions.AuthenticationFailed("Invalid authorization header.")
        try:
            token = parts[1].decode("ascii")
            claims = verify_access_token(token)
            user_id = UUID(claims["sub"])
        except JWKSUnavailable as exc:
            logger.warning("Could not reach the Supabase JWKS endpoint: %s", exc)
            raise AuthServiceUnavailable() from None
        except (jwt.InvalidTokenError, UnicodeDecodeError, ValueError, TypeError):
            # One generic message: do not tell an attacker which check failed.
            raise exceptions.AuthenticationFailed("Invalid or expired token.") from None

        from .models import DeletedAccount

        if DeletedAccount.objects.filter(pk=user_id).exists():
            raise exceptions.AuthenticationFailed("Invalid or expired token.")

        _note_signing_method(token)
        return SupabaseUser(id=user_id, email=claims.get("email")), claims

    def authenticate_header(self, request) -> str:
        # Makes DRF answer unauthenticated requests with 401 rather than 403.
        return f'{self.keyword} realm="api"'
