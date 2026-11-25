// Start the live-room realtime service on 127.0.0.1 (ADR-020).
//   node main.mjs [port=8004] [djangoPort=8001]
// Reads SUPABASE_URL, SUPABASE_JWT_AUDIENCE and SUPABASE_JWT_SECRET from the environment or,
// failing that, from backend/.env. Nothing else in that file is read.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { jwksCache, verifyToken } from "./jwt.mjs";
import { createRealtime, djangoClient } from "./server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const envFile = join(here, "..", "..", "backend", ".env");
const fileEnv = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
const setting = (name, fallback = "") => process.env[name] ?? fileEnv[name] ?? fallback;

const port = Number(process.argv[2] ?? 8004);
const djangoPort = Number(process.argv[3] ?? 8001);
const supabaseUrl = setting("SUPABASE_URL").replace(/\/+$/, "");
if (!supabaseUrl) {
  console.error("SUPABASE_URL is not set (environment or backend/.env).");
  process.exit(1);
}
const issuer = `${supabaseUrl}/auth/v1`;
const jwk = jwksCache(`${issuer}/.well-known/jwks.json`);
const hsSecret = setting("SUPABASE_JWT_SECRET");
const audience = setting("SUPABASE_JWT_AUDIENCE", "authenticated");

const service = createRealtime({
  port,
  verify: (token) => verifyToken(token, { issuer, audience, hsSecret, jwk }),
  django: djangoClient(`http://127.0.0.1:${djangoPort}`),
});
await service.ready;
console.log(`Live rooms realtime on 127.0.0.1:${service.port()} -> Django 127.0.0.1:${djangoPort}`);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => service.close().then(() => process.exit(0)));
}
