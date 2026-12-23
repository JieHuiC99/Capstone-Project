# ADR-022: Evaluator access without a dev setup (web URL and APK)

- **Status:** Accepted as the fallback only. The hosted app on Vercel (ADR-031) is the main route; the
  server deployment files described below were removed on 22 Dec 2026 because nothing used them.
- **Date:** 2026-11-30
- **Deciders:** Developer
- **Related requirements:** NFR-ACCESS-01 (new, Should), NFR-COST-01, NFR-PRIV-01..03,
  NFR-SEC-01..03; ADR-001, ADR-003, ADR-005, ADR-006, ADR-018, ADR-020

> **Update, 23 Dec 2026:** the UAT was carried out remotely on the hosted app, with the Groq models and an
> online form with a consent tick box. The text below describes the earlier plan for
> supervised sessions on the laptop.

## Context

Every feature runs on the developer's laptop:
- Django on 127.0.0.1;
- Ollama with Qwen2.5-1.5B;
- the WebAssembly speech, vision and live-room services;
- the Node relay on the laptop's Wi-Fi address;
- Expo Go loading the app through Metro.

Lecturers and examiners could therefore only try Lotl in person, on the same network. They need a web
link and an installable Android app.

**Constraints:**
- No card and zero recurring cost (NFR-COST-01).
- No native code that Smart App Control would block (ADR-006).
- No firewall or security change on the laptop.
- Every feature kept.
- The UAT consent form, ADR-003 and ADR-005 promise participants that their data is processed on
  the researcher's laptop.

The dialogue model, speech recognition and CLIP need 2–4 GB of RAM and real CPU. Free web hosts
(Vercel, Render and similar) offer about 0.5 GB or no long-running server. They can serve the web
pages but cannot run the models.

## Options considered (tried in this order, 30 Nov 2026)

| Option | Result |
|---|---|
| A. Hugging Face Docker Space (free CPU, 16 GB) | **Rejected:** Hugging Face now requires a paid PRO plan for Docker and Gradio Spaces (its new-Space page) |
| B. Azure for Students VM (US$100 credit, no card) | **Rejected:** the signup answered "You're not eligible for this benefit" for the Sunway account. It may reopen through the GitHub Student Developer Pack |
| C. Oracle Cloud Always Free (4 ARM cores, 24 GB) | Not used: signup needs a credit or debit card |
| D. GitHub Codespaces (free monthly allowance) | Not chosen: it must be started before each session and stops when idle |
| E. ngrok free tunnel | Not chosen: 1 GB and about 20k requests a month, plus a warning page for browser visitors |
| **F. Laptop + Cloudflare quick tunnel** | **Chosen:** free, no account, outgoing connection only |

## Decision

**F now. The server files stay ready for A or B if a free server becomes available.**

### The relay serves everything from one origin (done in commit 0ec9b37)

With `RELAY_WEB_ROOT` set, `scripts/api-relay.mjs` sends requests by path:

| Path | Goes to |
|---|---|
| `/api/`, `/admin` | Django |
| `/static/` | Django's collected static files |
| `/live/ws` | The realtime service |
| Anything else | The static web export |

One link therefore serves the whole app, with no cross-origin setup (L-62).

### Tunnel mode

`demo.ps1 -Tunnel` runs `cloudflared tunnel --url` to the relay.
- `cloudflared` only makes an outgoing connection, so nothing on the laptop's firewall changes.
- Each start gives a new `https://*.trycloudflare.com` link.
- The web build uses its own page origin as the API address, so one export works on every link.
- The APK keeps a server-address setting that can be pasted or opened from a link.
- Django accepts `*.trycloudflare.com` hosts only when tunnel mode sets them, along with the HTTPS
  proxy header.

### Server path (removed, never used)

`deploy/server/` held the following, for any Ubuntu server with 4 GB RAM or more:
- a Dockerfile;
- `start.sh`;
- a Docker Compose file with Caddy for automatic HTTPS;
- `setup-vm.sh`;
- `push.ps1`, which deploys from the laptop with the built-in `ssh`/`scp` and sends tracked files only.

The production settings are opt-in through environment variables, so the laptop is unaffected:
- `DJANGO_CSRF_TRUSTED_ORIGINS`;
- `DJANGO_BEHIND_TLS_PROXY`, which sets the proxy header and a one-day HSTS.

The health check runs `SELECT 1`, so a weekly ping (`keepalive.yml`, active once `PUBLIC_URL` is set)
keeps the free Supabase project from pausing.

### Data

- Evaluators use demo accounts.
- With the tunnel, processing stays on the laptop, so the consent statements remain true.
- Cloudflare relays the encrypted traffic: it terminates TLS at its edge.

## Consequences

**Performance**
- With the tunnel, speed is the laptop's own plus a little network delay.
- The laptop must be on, awake and running the demo.

**Security**
- The JWT checks (ADR-001) and per-user scoping are unchanged, and every endpoint except
  `/api/health/` needs a token.
- The link is public but unguessable, and it changes on each start.
- No inbound port is opened on the laptop.

**Ethics and privacy:** processing stays on the laptop. Cloudflare relays the traffic (see Data above).

**Usability**
- Evaluators open one link, with no Wi-Fi, QR or dev server needed.
- The cost is that the developer sends a new link each session, or the APK asks for it.

**Cost and maintainability**
- Free; `cloudflared` is a signed binary from Cloudflare, installed with winget.
- Quick tunnels have no uptime guarantee and allow up to 200 requests in flight. That is enough for
  evaluator sessions.

## Verification

- `scripts/test/relay-one-origin.test.mjs`: API and admin reach Django, the web app is served from the
  same origin, and `/static/` is served.
- `backend/tests/test_hosted_demo.py`: the health check runs a query; proxy and HSTS settings are off by
  default.
- Tests for the web build's same-origin API address and for the tunnel host settings.
- Through the tunnel, from the phone on mobile data: web sign-in, chat, voice and a live room. Latency
  goes in `eval/results/tunnel_spike.csv`.

## References

- Cloudflare Tunnel: Quick Tunnels (no account, 200 in-flight requests, no uptime guarantee).
- ngrok free plan limits.
- Hugging Face Spaces pricing (new-Space page, 30 Nov 2026).
- Azure for Students terms.
- Django deployment checklist.
