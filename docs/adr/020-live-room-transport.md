# ADR-020: Live-room transport

- **Status:** Accepted (developer, 25 Nov 2026, with the Phase 2 plan)
- **Date:** 2026-11-25
- **Deciders:** Developer (no separate supervisor sign-off, requirements v0.18)
- **Related requirements:** FR-LIVE-01..04, NFR-PERF-05, NFR-PRIV-03 (drafts, requested by the
  supervisor); NFR-SEC-01, NFR-SEC-03, NFR-RES-01, NFR-COST-01; ADR-001, ADR-006, ADR-018

## Context

The supervisor asked for live rooms: two signed-in learners talk in the target language, one on
the laptop (the static web export in a browser) and one on the phone (Expo Go), with Lotl as
facilitator. Messages must arrive within 1 s p50 on the LAN, show a typing indicator and survive
a reconnect with no loss or duplicates.

Constraints:
- **SAC (ADR-006):** pure Python or pure JavaScript only.
- **Network:** the phone reaches the laptop only through `scripts/api-relay.mjs`; Django listens
  on 127.0.0.1; no firewall or security setting may change.
- **RAM (ADR-018):** at most 300 MB added at rest; a new long-running process is a cost.
- **Cost:** no paid or usage-capped service, so not Supabase Realtime.
- **Expo Go:** no WebRTC. React Native, browsers and Node 24 all have a WebSocket client built in.

Before this decision the relay forwarded plain HTTP only; it dropped WebSocket handshakes.

### Spike (24–25 Nov, `eval/results/live_transport_spike.csv`)

Echo spikes for (b) and (c), each behind the real relay:
- 5 warm-up and 50 measured round trips, one every 150 ms;
- a reconnect test: 30 messages, with the receiver's connection dropped for 1.5 s after the
  10th, then resumed from its last sequence number.

The laptop ran the pinger. The phone echoed over the home 5 GHz Wi-Fi twice: first from a page
in its web browser, then from a temporary screen inside Expo Go (React Native's built-in
WebSocket and `fetch`). One-way time is half the round trip, because the two clocks are not
synchronised.

| Path | Transport | Round trip p50 / p90 / max (ms) | One-way p50 / p90 (ms) | Reconnect (30 sent) |
|---|---|---|---|---|
| Laptop → relay (LAN IP) → laptop | (b) Node `ws` | 3.5 / 6.1 / 10.8 | 1.8 / 3.0 | 0 lost, 0 duplicates |
| Laptop → relay (LAN IP) → laptop | (c) Django long-poll | 49.1 / 111.9 / 198.3 | 24.5 / 56.0 | 0 lost, 0 duplicates |
| Phone browser ↔ laptop over Wi-Fi | (b) Node `ws` | 15.2 / 91.8 / 146.4 | 7.6 / 45.9 | 0 lost, 0 duplicates |
| Phone browser ↔ laptop over Wi-Fi | (c) Django long-poll | 90.4 / 118.3 / 176.7 | 45.2 / 59.1 | 0 lost, 0 duplicates |
| **Expo Go** ↔ laptop over Wi-Fi | (b) Node `ws` | 19.6 / 139.5 / 158.0 | 9.8 / 69.8 | 0 lost, 0 duplicates |
| **Expo Go** ↔ laptop over Wi-Fi | (c) Django long-poll | 76.7 / 144.2 / 174.8 | 38.3 / 72.1 | 0 lost, 0 duplicates |

In Expo Go, (b) is about 4× faster at p50. The p90 values are close, because Wi-Fi jitter on
the phone dominates the tail for both. In the reconnect test the laptop pinger's connection was
the one dropped.

Lesson for Phase 2: the temporary screen joined with `after=0`, so it replayed and answered the
room's whole history. A real client joins from the room's current sequence number and uses
`after=<last seq>` only when it reconnects.

Private memory with the phone connected: the spike `ws` service 27.4 MB; the bare long-poll
Django process 33.4 MB, which is about what Django holds anyway (no extra process). The relay
was 47.2 MB during the runs (26 MB at rest in ADR-018).

ES256 signature checks with Node's built-in `crypto` (JWK import, `ieee-p1363` encoding) took
0.14 ms each, so option (b) needs no JWT package.

Option (a) was not spiked: (b) and (c) both met the target, and (a) would first need `channels`
and an ASGI server installed into the signed venv. It is ranked on its documented trade-offs.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| (a) Django Channels, ASGI server, in-memory channel layer | One codebase; the DRF auth class can be reused through middleware; Channels' test communicator | Replaces `runserver` for **every** API request. daphne brings Twisted and zope.interface, which has a C extension (SAC risk); uvicorn + wsproto is pure Python but still a server swap. Not measured |
| (b) Node service `services/realtime` with `ws` 8.x (pure JS), on 127.0.0.1, persisting through Django | Fastest: one-way p50 9.8 ms Expo Go ↔ laptop. Real push, so the typing indicator is cheap. Django and its server unchanged. Same pattern and `node --test` setup as `services/asr` and `services/vision`. 27 MB | One more long-running process. JWT verification exists in two languages (kept identical by shared test vectors). Needs the relay's upgrade forwarding |
| (c) Long-polling on the existing Django | No new process, package or relay change; DRF auth and Django test client reused; reconnect is built in (`after=<seq>`) | One-way p50 38 ms in Expo Go (45 ms in the phone browser), about 4× slower. Each waiting member holds a `runserver` thread and, unless closed first, a Supabase pooler connection (free tier has a small pool). Typing indicator and every send need extra HTTP requests |
| Supabase Realtime | Hosted | Usage-capped service, so excluded (NFR-COST-01) |
| WebRTC data channels | Peer to peer | Not available in Expo Go |

## Decision

**Option (b).** A localhost-only Node service `services/realtime` carries live rooms, and Django
stays the system of record.

1. **Relay.**
   - `scripts/api-relay.mjs` forwards WebSocket upgrades on `/live/ws` to
     `127.0.0.1:<realtimePort>`, byte for byte, with Node's built-in `net`.
   - Upgrades on other paths, or with no realtime port configured, get a 404.
   - Plain HTTP forwarding is unchanged.
2. **Service.**
   - `services/realtime` uses `ws` 8.x only, pinned in its own lockfile.
   - It is installed with `--ignore-scripts`; the optional native add-ons (`bufferutil`,
     `utf-8-validate`) are not installed.
   - CI checks that no `.node` file exists, as for `services/vision`.
   - It listens on 127.0.0.1 only, with a 64 KB message limit.
3. **Authentication (ADR-001).**
   - The client sends its Supabase access token in the **first message**, never in the URL, so it
     never appears in logs.
   - The service verifies it as Django does:
     - ES256 by `kid` from the project's JWKS (cached, refetched for an unknown `kid`), or HS256
       only if the server has the legacy secret;
     - a fixed algorithm allow-list;
     - `exp`, `aud = authenticated`, `iss = <SUPABASE_URL>/auth/v1`, and a UUID `sub`.
   - The socket is closed when the token expires, and the app reconnects with a fresh token.
   - Shared test vectors keep the JS and Python checks identical.
4. **Django is the authority.**
   - Every action the service takes (join, send, end) is an HTTP call to Django on 127.0.0.1,
     carrying the member's own token.
   - Django re-authenticates it, including the deleted-account check, and scopes every query to
     `request.user`. A non-member gets a 404.
   - Django assigns the per-room sequence number in the same transaction that stores the message.
   - The service only fans out what Django returned. It holds no durable state and never connects
     to the database.
5. **Reconnect.** A client rejoins with `after=<last seq>`, and the service replays the gap from
   Django. Clients drop anything with `seq <= last seq`, so a replay cannot duplicate a message.
   A first join (no `after`) starts at the room's current sequence number, with no history replay.
6. **Delivery to the partner (added in Phase 2).**
   - Messages differ per viewer: grammar feedback and the client id go to the author only.
   - Django's answer to a send therefore carries two views: the author's own, and `partner`,
     which Django prepares for the other member. The service forwards `partner` to the other
     member's socket without a second request, but only when its sequence number is the next
     one that socket expects.
   - After a gap, or for the same person on a second device, the service pulls from Django with
     that member's own token.
   - Push-to-talk audio goes over HTTP (`POST .../voice/`). The client then sends `nudge`, and
     the service pulls for every socket in the room.
7. **Feature flag.** `LIVE_ROOMS_ENABLED`, off by default, is reported by `/api/features/`.
   `demo.ps1 -Profile live` starts the service and passes its port to the relay.
8. **Laptop side (Phase 3).** The laptop runs the same app as a static web export
   (`npx expo export --platform web`), served on 127.0.0.1:8085 by `scripts/serve-web.mjs` (Node
   built-ins, localhost only), not Metro. It calls the API and `/live/ws` through the relay on
   127.0.0.1:8000; `demo.ps1 -Profile live` adds the page's origin to CORS for that run only.
9. **Fallback.** If the service cannot run, option (c) is the documented fallback. It needs no new
   process, and its measured latency also meets NFR-PERF-05.

## Consequences

- **Performance:**
  - The transport adds about 10 ms one-way at p50 between Expo Go and the laptop over the home
    Wi-Fi (p90 70 ms).
  - Saving each message to Supabase (Seoul) adds one database round trip on top. Phase 2 measures
    it end to end against the 1 s target.
- **Security:**
  - No new listening address. The service is on 127.0.0.1 behind the existing relay, and no
    firewall or security setting changes.
  - Tokens are never put in URLs or logs. Authorization stays in Django.
- **Ethics and privacy:**
  - The service keeps messages in memory only for fan-out. Transcripts live in Django, members
    only (NFR-PRIV-03).
- **Usability:**
  - Real push gives instant delivery and a cheap typing indicator.
  - Dropped connections resume without loss.
- **Cost and maintainability:**
  - Zero cost. One small pure-JS dependency (`ws`, MIT).
  - Two implementations of the token check to keep in step, covered by shared test vectors.
  - A third Node service, set up like the other two.
- **RAM:**
  - About 27 MB for the service. The laptop browser window running the web export is needed with
    any option, and is measured under `demo.ps1 -Profile live` in Phase 3 (ADR-018 budget).

## Verification

- **Relay:** `scripts/test/api-relay.test.mjs` (6 tests, all passing):
  - HTTP is forwarded unchanged;
  - Django down gives a 502;
  - a WebSocket on `/live/ws` works both ways;
  - other paths, a missing realtime port and a stopped service are refused.
- **Service** (`services/realtime`, `node --test`, 30 tests, all passing on 25 Nov):
  - 18 shared token vectors in `backend/tests/data/jwt_vectors.json`, which pytest also checks
    against Django's verifier: wrong key, unknown `kid`, tampered payload, `none` and RS256,
    HS256 with and without the server secret, expired, not yet valid, wrong `aud`/`iss`,
    missing `sub`/`exp`, a non-UUID `sub`;
  - through a fake Django: auth first or the socket closes; a non-member is refused; the
    partner receives the partner view; typing is never stored; no history replay on a first
    join; a reconnect gets exactly the gap; a gap is pulled with the member's own token; the
    socket closes at token expiry; frames over 64 KB are refused.
- **Backend:** `tests/test_live.py` (29 tests; the concurrent-send test runs on PostgreSQL in CI).
- **End to end on the laptop (25 Nov):** real Django (local SQLite, test-only HS256 secret),
  real service and real relay, with two WebSocket clients:
  - 50/50 messages delivered, 0 duplicates, one-way p50 38.7 ms, p90 42.9 ms;
  - after a drop, the reconnect replayed exactly seq 51–55;
  - feedback reached the author only, and a push-to-talk turn reached the partner after `nudge`.

  This checks the path only. Against Supabase every message pays the database round trips:
  7 queries for a send (down from 11 before tuning), and no extra request for the partner (L-56).
  Private memory: service 33 MB, relay 28 MB.
- **Measurement:** NFR-PERF-05 in Phase 4: message p50/p90 over ≥ 50 messages and voice p50/p90
  over ≥ 20 turns, phone in Expo Go ↔ laptop web export, written to `eval/results/`.

## References

- RFC 6455, The WebSocket Protocol.
- RFC 6202, Known Issues and Best Practices for the Use of Long Polling and Streaming in
  Bidirectional HTTP.
- `ws` 8.x README (optional `bufferutil` and `utf-8-validate`).
- Node.js `crypto.verify` and `createPublicKey` with JWK; `net` and `http` `upgrade` event.
- Supabase Auth JWT and JWKS documentation; ADR-001.
