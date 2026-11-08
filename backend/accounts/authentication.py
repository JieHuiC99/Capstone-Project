"""Authenticate API requests with Supabase Auth access tokens.

The mobile app signs in with Supabase Auth and sends the access token as
``Authorization: Bearer <token>``. Every token is verified here before any
view runs (docs/adr/001-identity-and-authorization.md, NFR-SEC-01):

* signature: asymmetric keys (ES256/RS256) from the project's JWKS endpoint,
  chosen by the token's ``kid``; or the legacy HS256 secret, accepted only
  when it is configured on the server;
* a fixed algorithm allow-list (never ``none``, never "whatever the token says");
* ``exp``, ``aud`` and ``iss`` claims, and a ``sub`` that is a valid UUID.

The caller is identified purely by the verified ``sub`` claim. The only
database access is one primary-key lookup that rejects tokens of deleted
accounts (FR-PRIV-01), which would otherwise stay valid until they expire.
"""

import logging
from dataclasses import dataclass, field
from functools import lru_cache
from uuid import UUID

import jwt
from django.conf import settings
from rest_framework import authentication, exceptions

logger = logging.getLogger(__name__)

ASYMMETRIC_ALGORITHMS = ("ES256", "RS256")
LEGACY_ALGORITHM = "HS256"
CLOCK_LEEWAY_SECONDS = 10
JWKS_TIMEOUT_SECONDS = 5
JWKS_CACHE_SECONDS = 600

_signing_method_logged = False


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


def expected_issuer() -> str:
    return f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"


@lru_cache(maxsize=1)
def get_jwks_client() -> jwt.PyJWKClient:
    """Shared JWKS client; caches public keys and refetches on an unknown ``kid``."""
    return jwt.PyJWKClient(
        f"{expected_issuer()}/.well-known/jwks.json",
        cache_keys=True,
        lifespan=JWKS_CACHE_SECONDS,
        timeout=JWKS_TIMEOUT_SECONDS,
    )


def _signing_key(token: str, algorithm: str | None):
    """Return the key that may verify a token signed with ``algorithm``, or refuse."""
    if algorithm in ASYMMETRIC_ALGORITHMS:
        try:
            return get_jwks_client().get_signing_key_from_jwt(token).key
        except jwt.PyJWKClientConnectionError:
            raise
        except jwt.PyJWKClientError as exc:
            raise jwt.InvalidTokenError("No matching signing key.") from exc
    if algorithm == LEGACY_ALGORITHM and settings.SUPABASE_JWT_SECRET:
        return settings.SUPABASE_JWT_SECRET
    # Includes "none" and HS256 when no legacy secret is configured, which
    # blocks algorithm-confusion attacks that sign with a public key as an HMAC secret.
    raise jwt.InvalidAlgorithmError(f"Algorithm {algorithm!r} is not accepted.")


def verify_access_token(token: str) -> dict:
    """Return the token's claims if, and only if, every check passes."""
    algorithm = jwt.get_unverified_header(token).get("alg")
    key = _signing_key(token, algorithm)
    return jwt.decode(
        token,
        key=key,
        algorithms=[algorithm],  # already checked against the allow-list above
        audience=settings.SUPABASE_JWT_AUDIENCE,
        issuer=expected_issuer(),
        leeway=CLOCK_LEEWAY_SECONDS,
        options={"require": ["exp", "sub", "aud", "iss"]},
    )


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
        except jwt.PyJWKClientConnectionError as exc:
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
