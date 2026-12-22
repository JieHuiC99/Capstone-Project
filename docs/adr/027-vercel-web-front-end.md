# ADR-027: Serve the web app from Vercel, keep the backend on Render

- **Status:** Accepted; the Render backend is superseded by ADR-031. The app's address is now
  `https://lotl-cp.vercel.app`
- **Date:** 2026-12-07
- **Deciders:** Developer; suggested by the supervisor (7 Dec 2026)
- **Related requirements:** NFR-ACCESS-01, NFR-COST-01; ADR-022, ADR-023, ADR-024

## Context

The hosted evaluator demo runs everything on one free Render web service (ADR-023): the relay
serves the web app, `/api` (Django), `/live/ws` (live rooms) and the speech decoder. The free
service sleeps after about 15 minutes idle and takes about 50 seconds to wake. During that time a
visitor sees a blank page. The supervisor suggested Vercel.

Vercel serves static sites from a global CDN and never sleeps. It cannot run Lotl's backend:
- no long-running processes (the Node speech decoder, the start-up seeding);
- no WebSockets (live rooms);
- serverless Python functions time out on long model calls and start cold.

## Options considered

1. **Move everything to Vercel.** Not possible without rewriting the backend.
2. **Web app on Vercel, backend on Render (chosen).**
3. **Stay on Render only.** The page itself stays blank while the service wakes.

## Decision

- Vercel builds `mobile/` with `npx expo export --platform web` (`mobile/vercel.json`) and serves `dist/`.
- `/api/*` is rewritten to `https://lotl-demo.onrender.com/api/*`. The browser sees one origin, so there are no CORS or CSRF changes, and the API keeps using bearer tokens.
- Live rooms connect straight to Render (`EXPO_PUBLIC_LIVE_WS_URL=wss://lotl-demo.onrender.com`), because Vercel rewrites cannot carry WebSockets.
- The eight dynamic routes (`/card/:id` and so on) are rewritten to their exported `[id].html` files.
- Render keeps serving the full demo as before, so both links work.

## Consequences

- **Good:**
  - the page opens at once, always;
  - every push to `main` redeploys the web app automatically;
  - zero cost on the Hobby plan.
- **Bad:**
  - the first API call after an idle period still waits for Render to wake (the in-app "waking up" banner covers it);
  - Vercel's Hobby plan has usage limits (L-75), which NFR-COST-01 discourages; acceptable for a demo;
  - two hosts to keep in step: the API address is written into `vercel.json`.
- Supabase must list the Vercel address among its allowed redirect URLs for sign-in by email link and Google.

## Verification

- `https://lotl-alpha.vercel.app` (production alias) loads the sign-in page.
- `/api/health/` answers through the rewrite.
- Sign-in, Review and Chat work.
- A dynamic page such as `/roleplay/1` opens directly.
