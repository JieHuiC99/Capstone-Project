# Week 11 (7 – 13 Dec 2026)

## 7 Dec 2026: whole-project audit and fixes

Three read-only audits (app, backend and deployment, documentation) found no security or deployment
blocker: every view is scoped to the caller, RLS covers every table, and nothing imports removed code.

- **App bugs fixed:**
  - letter cards (kana, Hangul, pinyin) would have shown their stored example *word* object as a sentence; the API now sends only text examples and the card shows them only on word cards
  - Korean and Mandarin letter cards spoke with the Japanese voice and showed the Japanese voice warning; every card now uses the course voice
  - QR join for live rooms could not scan in the APK (`barcodeScannerEnabled` was off)
  - the alphabet chart showed empty "Voiced" and "Combinations" groups for Korean and Mandarin
  - Shadowing offered scored rounds where the server cannot transcribe the language; it now offers listen-and-repeat
  - ten screens could only show an error after a cold-start timeout; they now have **Try again**
  - onboarding asks Korean and Mandarin beginners about Hangul and pinyin, not only Japanese about hiragana
  - smaller: "Read aloud" heading, leftover tutor-booking wording, a neutral network message on the hosted app, debug logs only in development, no "not available" flash while settings load
- **Backend and deployment:**
  - per-learner rate limit on model turns (chat, spoken turns, read aloud, say it again; `TURN_RATE`, 30 a minute), so one account cannot use up the shared Groq quota
  - Django admin only with `DEBUG` on (it was reachable through the hosted relay)
  - `seed_n4` can no longer turn N5 words into N4 cards; `seed_examples` writes in batches and removes examples a rebuild dropped
  - `start.sh` warns when `SUPABASE_SECRET_KEY` is missing and prints why it stopped
  - CI: missing-migration check, deploy-script syntax check, Supabase API roles created so the RLS revoke path is tested; deploys only from `main`
- **Documentation:** test-case links completed in the traceability matrix, stale counts and dates refreshed (880 backend tests, 323 app tests, 83 manual cases), demo script updated with today's features and the level-control answer, ADR index added, data model updated, phone checklist `docs/demo/device-checklist.md`, limitation L-74
- **UAT setup kept as planned:** the UAT runs on the laptop setup with the local models, examiners use the hosted demo; `level_compliance.py` reports the two models apart
