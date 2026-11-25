// Supabase access-token check for the realtime service, identical to Django's (ADR-001, ADR-020).
//
// * ES256 by `kid` from the project's JWKS (Node's built-in crypto, raw r||s signature), or
//   HS256 only when the server has the legacy secret;
// * a fixed algorithm allow-list (never "none", never what the token asks for);
// * exp, nbf and iat with 10 s leeway; aud = authenticated; iss = <SUPABASE_URL>/auth/v1;
//   a UUID sub.
// backend/tests/data/jwt_vectors.json is checked by this file's tests and by pytest, so both
// verifiers accept and refuse exactly the same tokens.

import { createHmac, createPublicKey, timingSafeEqual, verify } from "node:crypto";

export const LEEWAY_SECONDS = 10;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUIRED = ["exp", "sub", "aud", "iss"];

export class TokenError extends Error {}

function b64json(part) {
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new TokenError("malformed token");
  }
}

function checkEs256(signingInput, signature, jwk) {
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256") throw new TokenError("unknown signing key");
  if (signature.length !== 64) throw new TokenError("malformed ES256 signature");
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y }, format: "jwk" });
  const ok = verify("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" }, signature);
  if (!ok) throw new TokenError("bad signature");
}

function checkHs256(signingInput, signature, secret) {
  const expected = createHmac("sha256", secret).update(signingInput).digest();
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    throw new TokenError("bad signature");
  }
}

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Verify a token and return its claims, or throw TokenError.
 * @param {string} token
 * @param {{issuer: string, audience?: string, hsSecret?: string,
 *          jwk: (kid: string|undefined) => Promise<object|undefined>, now?: number}} opts
 */
export async function verifyToken(token, opts) {
  if (typeof token !== "string") throw new TokenError("no token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new TokenError("malformed token");
  const [headB64, payloadB64, sigB64] = parts;
  const header = b64json(headB64);
  const claims = b64json(payloadB64);
  const signature = Buffer.from(sigB64, "base64url");
  const signingInput = `${headB64}.${payloadB64}`;

  if (header.alg === "ES256") {
    checkEs256(signingInput, signature, await opts.jwk(header.kid));
  } else if (header.alg === "HS256" && opts.hsSecret) {
    checkHs256(signingInput, signature, opts.hsSecret);
  } else {
    throw new TokenError(`algorithm ${JSON.stringify(header.alg)} is not accepted`);
  }

  for (const name of REQUIRED) {
    if (!(name in claims)) throw new TokenError(`missing ${name}`);
  }
  const now = opts.now ?? Date.now() / 1000;
  if (!isNumber(claims.exp) || claims.exp <= now - LEEWAY_SECONDS) throw new TokenError("expired");
  if ("nbf" in claims && (!isNumber(claims.nbf) || claims.nbf > now + LEEWAY_SECONDS)) {
    throw new TokenError("not yet valid");
  }
  if ("iat" in claims && (!isNumber(claims.iat) || claims.iat > now + LEEWAY_SECONDS)) {
    throw new TokenError("issued in the future");
  }
  const audience = opts.audience ?? "authenticated";
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!auds.includes(audience)) throw new TokenError("wrong audience");
  if (claims.iss !== opts.issuer) throw new TokenError("wrong issuer");
  if (typeof claims.sub !== "string" || !UUID_RE.test(claims.sub)) throw new TokenError("bad sub");
  return claims;
}

/**
 * The project's signing keys, cached for 10 minutes and refetched (at most every 30 s) when a
 * token names an unknown kid, as Django does.
 */
export function jwksCache(url, { ttlMs = 600_000, minRefetchMs = 30_000, fetchImpl = fetch } = {}) {
  let keys = new Map();
  let fetchedAt = 0;
  async function refresh() {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new TokenError(`JWKS unavailable (${res.status})`);
    const body = await res.json();
    keys = new Map((body.keys ?? []).filter((k) => k.kid).map((k) => [k.kid, k]));
    fetchedAt = Date.now();
  }
  return async function jwk(kid) {
    const age = Date.now() - fetchedAt;
    if (age > ttlMs || (!keys.has(kid) && age >= minRefetchMs)) await refresh();
    return keys.get(kid);
  };
}
