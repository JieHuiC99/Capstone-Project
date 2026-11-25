// The Node verifier must agree with Django on every shared vector (NFR-SEC-01, ADR-020).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { jwksCache, TokenError, verifyToken } from "../jwt.mjs";

const data = JSON.parse(
  readFileSync(new URL("../../../backend/tests/data/jwt_vectors.json", import.meta.url), "utf8"),
);
const keys = new Map(data.jwks.map((k) => [k.kid, k]));

for (const vector of data.vectors) {
  test(`NFR_SEC_01 shared vector ${vector.name}`, async () => {
    let accepted = true;
    try {
      await verifyToken(vector.token, {
        issuer: `${data.issuer_base}/auth/v1`,
        audience: data.audience,
        hsSecret: vector.hs_secret,
        jwk: async (kid) => keys.get(kid),
        now: data.now,
      });
    } catch (err) {
      assert.ok(err instanceof TokenError || err instanceof Error);
      accepted = false;
    }
    assert.equal(accepted, vector.valid);
  });
}

test("NFR_SEC_01 JWKS is cached and refetched for an unknown kid", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok: true, json: async () => ({ keys: data.jwks }) };
  };
  const jwk = jwksCache("http://jwks.test", { fetchImpl, minRefetchMs: 0 });
  assert.equal((await jwk("vector-key")).kid, "vector-key");
  await jwk("vector-key");
  assert.equal(calls, 1);
  assert.equal(await jwk("unknown"), undefined);
  assert.equal(calls, 2);
});
