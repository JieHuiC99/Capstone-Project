# ADR-024: Android APK and an always-on hosted demo

- **Status:** Superseded: the product is web-first (ADR-028) and hosted on Vercel (ADR-031); no APK was released
- **Date:** 2026-12-03
- **Deciders:** Developer
- **Related requirements:** NFR-ACCESS-01; TC-ACCESS-01; ADR-022, ADR-023

> **Update, 23 Dec 2026:** the UAT was carried out remotely on the hosted app, with the Groq models and an
> online form with a consent tick box. The evaluated configuration is therefore the hosted
> app, not the laptop described below.

## Context

- The hosted demo (ADR-023) runs on Render's free plan at `https://lotl-demo.onrender.com`.
  The phone app still reached the API through Expo Go and the laptop's Wi-Fi address
  (`mobile/.env`). It worked only while the laptop ran `expo start` on the same network, and
  every new network or restart needed a new QR code.
- Render's free plan sleeps a service after about 15 minutes without traffic. The first request
  then waits about a minute (`mobile/src/lib/server-wake.ts` shows a "waking" banner). The weekly
  `keepalive.yml` keeps Supabase from pausing, but it cannot keep Render awake.
- The project constraint is free, open-source tools and no usage-capped services. The demo layer
  already makes one exception, Groq's free tier, for the hosted demo only (ADR-023).

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep Expo Go and the laptop | No new tools | Needs the laptop, the same Wi-Fi and a new QR code each time |
| B. Expo Go and an EAS Update link | No install beyond Expo Go | Examiners still need the matching Expo Go version; hosting the updates is usage-capped |
| C. Android APK built once with EAS Build, pointed at Render | One tap from the home screen; no laptop, QR code or Expo Go | Builds use the free EAS quota; Android only (iOS is Won't, L-61) |
| D. APK built locally with Gradle | No outside build service | Needs the Android SDK and JDK 17, about 8–10 GB, on a 7.7 GB RAM laptop |
| Keep-awake: GitHub Actions cron | No new account | Scheduled runs are often 10–30 min late, so the service still sleeps |
| Keep-awake: free uptime monitor (UptimeRobot or cron-job.org) | Pings every 5–10 min, reliably | One more free account |

## Decision

- **C, with D as the fallback.** `mobile/eas.json` has a `preview` profile that builds an APK
  (`android.buildType: apk`, `distribution: internal`) with
  `EXPO_PUBLIC_API_BASE_URL=https://lotl-demo.onrender.com`.
  - The public Supabase URL and publishable key come from EAS environment variables
    (`environment: preview`), as the web build gets them from repository variables. Nothing new
    is committed.
  - EAS Build is used only to produce the file. The running app never calls Expo's services, so
    the quota limits rebuilds, not use.
- **A free uptime monitor** sends GET `/api/health/` every 5–10 minutes. One always-on free
  service uses about 744 of Render's 750 free instance hours a month.
- `/api/health/?deep=1` also asks whether the conversation model answers, so a failed check
  separates "server down" from "server up but AI down". The answer is cached for a minute.
- The evaluated configuration is unchanged: the laptop with the local models (ADR-003, ADR-023).

## Consequences

- **Performance:** no cold start while the monitor runs. Groq latency still has to be measured
  (`eval/results/hosted_spike.csv`).
- **Security:** the APK holds only public values (API URL, Supabase URL, publishable key), the
  same as the web build. All data still goes through Django with JWT checks (ADR-002).
- **Ethics and privacy:** unchanged from ADR-023. Hosted-demo text and speech go to Groq, and
  evaluators are told this. No participant data is collected through the hosted demo.
- **Usability:** examiners install the app once and open it like any other app. The web URL
  still works on any device.
- **Cost and maintainability:** zero cost. There are two outside free tiers (EAS builds, the
  uptime monitor) beyond ADR-023's, both outside the running app and both recorded here. If
  either goes away, the fallbacks are a local Gradle build and opening the demo a few minutes
  early.

## Verification

- TC-ACCESS-01: the APK opens and signs in on mobile data, with the laptop switched off.
- After an hour with no use, the first `/api/health/` request answers in under 2 seconds.
- `/api/health/?deep=1` returns 200 with `"model": "ok"` on the hosted demo.
- Tests: `test_NFR_ACCESS_01_deep_health_reports_whether_the_model_answers`, plus the Groq
  retry, model-error and label tests in `backend/tests/test_groq_engines.py`.

## References

- Expo, *EAS Build: build APKs for Android emulators and devices*, docs.expo.dev.
- Render, *Deploy for free* (free instance hours and spin-down), render.com/docs/free.
- ADR-022 (tunnel), ADR-023 (cloud engines for the hosted demo).
