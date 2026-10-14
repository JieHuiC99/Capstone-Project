# ADR-001: Identity and authorization model

- **Status:** Accepted (developer); to be reviewed with the supervisor
- **Date:** 2026-10-14
- **Deciders:** Developer; supervisor review pending
- **Related requirements:** FR-AUTH-01, FR-AUTH-02, FR-PRIV-01, NFR-SEC-01, NFR-SEC-02, NFR-SEC-03

## Context

1. **Identity type.** Supabase Auth identifies each user by a UUID, carried in
   the access token's `sub` claim. The CP1 ERD used `users.id INT`, which
   cannot hold it.
2. **Row-level security (RLS) does not constrain Django.** Proposal 3.4 states
   that Supabase security policies ensure each user can access only their own
   records. Django, however, connects to PostgreSQL as the `postgres` role,
   which owns the tables and has the `bypassrls` attribute on Supabase. RLS
   therefore does **not** apply to any query Django makes.
3. **The publishable key is public, and the Data API is reachable with it.**
   The mobile app must ship the Supabase URL and publishable (anon) key to
   sign users in. Supabase's Data API (PostgREST) exposes tables in exposed
   schemas (normally `public`) to that key. Supabase's documentation warns:
   "A table in an exposed schema without RLS is readable and writable by any
   role with a grant on it." Django creates its tables in `public`, so without
   protection anyone holding the app could read or modify every user's data
   directly, bypassing Django.
4. **Token signing.** Supabase now supports asymmetric signing keys (ES256
   recommended, RS256 supported) whose public keys are published at
   `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`, with
   the key chosen by the token's `kid` header. The legacy HS256 shared secret
   remains available for backward compatibility but is no longer recommended.
   The issuer (`iss`) is `https://<project-ref>.supabase.co/auth/v1`.

## Options considered

**Where data access is enforced**

| Option | Advantages | Disadvantages |
|---|---|---|
| A. App reads/writes Supabase directly; RLS is the main control; Django only for AI | Less backend code | Business logic (FSRS scheduling, scoring) would be split between client and server; two data paths double the attack surface; RLS policies are harder to unit-test |
| **B. All data through Django; Django verifies the Supabase JWT and scopes every query to the user; RLS as defence in depth** | One enforcement point, fully testable with pytest; server-side logic stays server-side | Every endpoint must scope its queries (mitigated below) |
| C. Replace Supabase Auth with Django's own authentication | No external token verification | Contradicts the proposal; would need email verification, password reset and token handling to be written and secured by hand |

**How the user is represented in the database**

| Option | Advantages | Disadvantages |
|---|---|---|
| **i. `profiles` table keyed by the UUID (`user_id = sub`)** | One identity, no duplication; matches the token directly | No database-level foreign key to `auth.users` |
| ii. Django `User` row with an INT key and `username = sub` | Works with Django's auth framework | Duplicate identity; unused password fields; two ids per user to keep in sync |
| iii. Foreign key to `auth.users(id)` | Database-enforced link | `auth` schema is managed by Supabase, not Django, and does not exist in the test database |

## Decision

1. **Sign-in only through Supabase Auth** in the app. The app sends
   `Authorization: Bearer <access token>` on every request to Django.
2. **A DRF authentication class verifies every token:**
   - signature, using the project's JWKS when it uses asymmetric keys (key
     chosen by `kid`, keys cached in memory and refetched when an unknown
     `kid` appears), or the HS256 secret from the server environment for a
     legacy project;
   - a fixed **algorithm allow-list** (never `none`, never the algorithm the
     token claims for itself);
   - `exp` (at most a few seconds of clock leeway), `aud` (`authenticated`;
     to be confirmed on a real token in Sprint 1) and `iss`
     (`<SUPABASE_URL>/auth/v1`); `sub` must be present.

   On success, `request.user` is a lightweight principal holding the UUID; no
   database query is needed to authenticate. On failure Django returns 401
   without revealing why.
3. **`profiles.user_id` is a UUID primary key equal to `sub`.** The profile is
   created on first use. There is no database foreign key to `auth.users`.
4. **Authorization (primary control):** every queryset is filtered by
   `user_id = request.user.id`, through a shared base class rather than
   per-view code. A request for another user's object returns **404**, not
   403, so it does not reveal that the object exists.
5. **Defence in depth (RLS):** a migration enables RLS on every app table and
   revokes the `anon` and `authenticated` grants on them (PostgreSQL only;
   skipped on the SQLite test database). With RLS on and no permissive
   policies, the Data API returns nothing for the publishable key. If
   Supabase's security advisor still flags the tables, they move to a schema
   that the Data API does not expose.
6. **Account deletion (FR-PRIV-01):** Django deletes the user's rows, then calls
   the Supabase Auth admin API to delete the auth user, using the
   service-role (secret) key held **only** in the backend environment.

## Consequences

- **Performance:** token checks are local after the first JWKS fetch (cached),
  so there is no network call per request.
- **Security:** a single, testable enforcement point. The main residual risk is
  an endpoint that forgets to scope its query; mitigated by the shared base
  class and an isolation test for every endpoint. Key rotation is handled by
  `kid` lookup with cache refresh.
- **Ethics and privacy:** Django never sees passwords; it stores the UUID, not
  the email. Data API exposure of personal data is closed by RLS.
- **Usability:** Supabase provides email confirmation and password-reset
  flows; reset links need the app's deep-link scheme (`languagecoach://`).
- **Cost and maintainability:** no extra services. The verifier must follow
  Supabase signing-key changes; the configuration is environment-driven.
- **Report correction:** the final report should state that per-user query
  scoping in Django is the primary access control and that RLS is defence in
  depth for the Supabase Data API, replacing the CP1 wording in Section 3.4.

## Verification

- Automated (NFR-SEC-01): valid token accepted; expired, forged-signature,
  wrong-audience and wrong-issuer tokens rejected with 401; user A cannot read
  or modify user B's data (404).
- Manual (NFR-SEC-03, TC-SEC-03): a Data API request for an app table using
  only the publishable key returns no rows.
- Sprint 1: confirm which signing method the project uses and the `aud` value
  on a real access token; amend this ADR if either differs.

## References

- Supabase docs: JWT signing keys; JSON Web Tokens; Row Level Security (accessed 14 Oct 2026).
- CP1 proposal, Sections 3.4 and 3.5.1.
