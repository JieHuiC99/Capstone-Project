# Architecture decision records

One record per significant decision, written from `000-template.md`. "Proposed" means that the decision
is implemented and in use but its record still lists checks to finish (usually measurements on the
phone). Since requirements v0.18 the developer accepts decisions; there is no separate supervisor
sign-off.

| ADR | Decision | Status |
|---|---|---|
| [001](001-identity-and-authorization.md) | Identity and authorization: Supabase sign-in, Django verifies the JWT and scopes every query | Accepted |
| [002](002-primary-keys-and-fsrs-card-state.md) | UUID profile key, BIGINT elsewhere; FSRS card state and append-only review logs | Accepted |
| [003](003-inference-placement.md) | Where the voice models run (CPU laptop: Whisper base, Qwen2.5-1.5B, Piper) | Accepted |
| [004](004-grammar-feedback.md) | Grammar feedback: curated rules plus a constrained model | Accepted |
| [005](005-voice-audio-pipeline.md) | Audio format, decoding and model hosting for voice practice | Accepted |
| [006](006-sac-proof-runtime.md) | A runtime that Windows Smart App Control cannot block | Accepted |
| [007](007-expo-sdk-58.md) | Expo SDK 58 | Accepted |
| [008](008-asr-in-webassembly.md) | Speech recognition in WebAssembly, in a local Node service | Accepted |
| [009](009-animated-design-system.md) | Animated design system | Accepted (theme later changed by 012) |
| [010](010-adaptive-loop-and-scheduler-study.md) | Adaptive learning loop and a controlled scheduler study | Accepted (study switched off until ethics approval) |
| [011](011-language-packs.md) | Language packs: Japanese, Korean, Mandarin, English | Accepted |
| [012](012-lotl-brand-and-pink-theme.md) | The Lotl brand, a pink theme and the axolotl mascot | Accepted |
| [013](013-anki-style-fsrs-depth.md) | Anki-style FSRS depth: deck options, card management, card types, import | Accepted |
| [014](014-bring-your-own-past-papers.md) | Bring-your-own official past papers and an exam-date planner | Accepted |
| [015](015-tutor-role-and-data-sharing.md) | A tutor role with consented data sharing (directory and bookings removed 5 Dec) | Accepted |
| [016](016-camera-ar-webassembly-detection.md) | Camera AR with object detection in WebAssembly | Accepted |
| [017](017-clip-zero-shot-identification.md) | "What's this?" with CLIP zero-shot identification | Accepted |
| [018](018-ram-budget-and-lazy-loading.md) | RAM budget and lazy loading | Proposed |
| [019](019-curriculum-constrained-replies.md) | Curriculum-constrained replies: the level checker (see `docs/level-control.md`) | Proposed |
| [020](020-live-room-transport.md) | Live-room transport | Accepted |
| [021](021-3d-world-rendering.md) | 3D rendering for the roleplay café (spike removed 5 Dec) | Proposed |
| [022](022-hosted-evaluator-demo.md) | Evaluator access through a tunnel to the laptop | Fallback only; main route is 031 |
| [023](023-hosted-demo-cloud-engines.md) | Hosted evaluator demo on Render with cloud engines (Groq) | Hosting superseded by 031 (engines kept) |
| [024](024-android-apk-and-always-on-demo.md) | Android APK and an always-on hosted demo | Superseded by 028 and 031 |
| [025](025-hosted-ar-cloud-vision.md) | Camera AR on the hosted demo with a cloud vision model | Accepted |
| [027](027-vercel-web-front-end.md) | Web app served from Vercel, backend kept on Render | Superseded by 031 |
| [028](028-web-first-product.md) | Web-first product; native Android build descoped | Accepted |
| [029](029-decks-and-study-sessions.md) | Decks, own flashcards and Anki-style study sessions on the existing FSRS tables | Accepted |
| [030](030-on-device-camera-ar.md) | Live camera AR detected on the learner's device (MediaPipe) | Accepted |
| [031](031-vercel-api-and-supabase-realtime.md) | API on Vercel; live rooms signal through Supabase Realtime; Render removed | Accepted |
