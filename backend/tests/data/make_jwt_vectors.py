"""Write jwt_vectors.json: shared token checks for Django and services/realtime (ADR-020).

The same file is read by tests/test_jwt_vectors.py (Python, accounts/authentication.py) and by
services/realtime/test/jwt.test.mjs (Node), so both verifiers must agree on every case.

The keys are throwaway test keys made from fixed numbers, so the file is reproducible.
They protect nothing. Run from backend/:  python tests/data/make_jwt_vectors.py
"""

import base64
import hashlib
import hmac
import json
from pathlib import Path

import ecdsa

ISSUER_BASE = "https://vectors.supabase.co"
ISSUER = f"{ISSUER_BASE}/auth/v1"
KID = "vector-key"
HS_SECRET = "vector-hs256-secret-for-tests-only"
SUB = "6f1c1f0e-3b7a-4a59-9a43-5d0f3e1b2c4d"
NOW = 1_800_000_000  # the "current time" both verifiers use for these vectors
FAR = NOW + 3600

KEY = ecdsa.SigningKey.from_secret_exponent(0x1F2E3D4C5B6A79880, curve=ecdsa.NIST256p)
OTHER = ecdsa.SigningKey.from_secret_exponent(0x0A1B2C3D4E5F6071, curve=ecdsa.NIST256p)


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def jwk(key) -> dict:
    point = key.get_verifying_key().to_string()
    return {"kty": "EC", "crv": "P-256", "alg": "ES256", "kid": KID,
            "x": b64(point[:32]), "y": b64(point[32:])}  # fmt: skip


def claims(**changes) -> dict:
    out = {"sub": SUB, "aud": "authenticated", "iss": ISSUER, "iat": NOW - 60, "exp": FAR,
           "role": "authenticated"}  # fmt: skip
    for name, value in changes.items():
        if value is None:
            out.pop(name, None)
        else:
            out[name] = value
    return out


def es256(body: dict, key=KEY, kid=KID, alg="ES256") -> str:
    head = b64(json.dumps({"alg": alg, "typ": "JWT", "kid": kid}).encode())
    payload = b64(json.dumps(body).encode())
    signing_input = f"{head}.{payload}".encode()
    signature = key.sign_deterministic(
        signing_input, hashfunc=hashlib.sha256, sigencode=ecdsa.util.sigencode_string
    )
    return f"{head}.{payload}.{b64(signature)}"


def hs256(body: dict, secret=HS_SECRET) -> str:
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = b64(json.dumps(body).encode())
    mac = hmac.new(secret.encode(), f"{head}.{payload}".encode(), hashlib.sha256).digest()
    return f"{head}.{payload}.{b64(mac)}"


def unsigned(body: dict) -> str:
    head = b64(json.dumps({"alg": "none", "typ": "JWT"}).encode())
    return f"{head}.{b64(json.dumps(body).encode())}."


def tampered() -> str:
    head, _, signature = es256(claims()).split(".")
    other = b64(json.dumps(claims(sub="00000000-0000-4000-8000-000000000000")).encode())
    return f"{head}.{other}.{signature}"


def vectors() -> list[dict]:
    v = [
        ("es256_valid", es256(claims()), "", True),
        ("es256_aud_list_valid", es256(claims(aud=["other", "authenticated"])), "", True),
        ("es256_wrong_key", es256(claims(), key=OTHER), "", False),
        ("es256_unknown_kid", es256(claims(), kid="someone-else"), "", False),
        ("es256_tampered_payload", tampered(), "", False),
        ("es256_expired", es256(claims(exp=NOW - 3600)), "", False),
        ("es256_not_yet_valid", es256(claims(nbf=NOW + 3600)), "", False),
        ("es256_wrong_audience", es256(claims(aud="anon")), "", False),
        ("es256_wrong_issuer", es256(claims(iss="https://evil.example/auth/v1")), "", False),
        ("es256_missing_sub", es256(claims(sub=None)), "", False),
        ("es256_missing_exp", es256(claims(exp=None)), "", False),
        ("es256_sub_not_uuid", es256(claims(sub="admin")), "", False),
        ("alg_none", unsigned(claims()), "", False),
        ("alg_rs256_header", es256(claims(), alg="RS256"), "", False),
        ("hs256_without_server_secret", hs256(claims()), "", False),
        ("hs256_with_server_secret", hs256(claims()), HS_SECRET, True),
        ("hs256_wrong_secret", hs256(claims(), secret="guess"), HS_SECRET, False),
        ("hs256_expired", hs256(claims(exp=NOW - 3600)), HS_SECRET, False),
    ]
    return [{"name": n, "token": t, "hs_secret": s, "valid": ok} for n, t, s, ok in v]


def main() -> None:
    out = {
        "note": "Test-only keys and tokens (ADR-020). Regenerate with make_jwt_vectors.py.",
        "issuer_base": ISSUER_BASE,
        "audience": "authenticated",
        "now": NOW,
        "leeway_seconds": 10,
        "jwks": [jwk(KEY)],
        "vectors": vectors(),
    }
    path = Path(__file__).with_name("jwt_vectors.json")
    path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(out['vectors'])} vectors to {path}")


if __name__ == "__main__":
    main()
