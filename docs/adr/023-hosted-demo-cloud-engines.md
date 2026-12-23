# ADR-023: Hosted evaluator demo with cloud AI engines

- **Status:** Accepted for the cloud engines; the Render hosting is superseded by ADR-031
- **Date:** 2026-12-01
- **Deciders:** Developer
- **Related requirements:** NFR-ACCESS-01, NFR-COST-01, NFR-PRIV-01; ADR-003, ADR-005, ADR-008,
  ADR-019, ADR-022

> **Update, 23 Dec 2026:** the UAT was carried out remotely on the hosted app, with the Groq models and an
> online form with a consent tick box. Statements below that UAT participants never use the
> hosted app, or that results come only from the laptop, describe the plan at the time.

## Context

Evaluators need to try Lotl from any network, with no Wi-Fi, hotspot or tunnel set-up. All of
Lotl's AI runs on the developer's laptop (ADR-003: Qwen2.5-1.5B in Ollama; ADR-008: Whisper base in
WebAssembly). ADR-022 therefore relied on a tunnel to the laptop, and that failed in practice
(1 Dec 2026):
- **Cloudflare quick tunnel:** its outbound port 7844 was blocked on both the campus Wi-Fi and the
  developer's mobile hotspot. Cloudflare's own pre-check reported `hard_fail`.
- **Microsoft Dev Tunnels:** the CLI reached no service ("SSL connection could not be established")
  on the same connection.
- **The hotspot itself** is unreliable.

A free server that could run the local models was not available: Hugging Face Docker Spaces are
now paid, Azure for Students refused the account, and Oracle needs a card (ADR-022).

Comparable AI projects are reachable from anywhere because they call cloud AI and run on free
hosts. Lotl's engines are already swappable through settings, using `import_string`:
- `DIALOGUE_CLIENT`;
- `VOICE_DECODER` and `VOICE_ASR`;
- `VISION_DETECTOR`.

Rule-based safeguards, the level checker (FR-CHAT-07) and the language filter (L-14), apply to
any model.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep tunnelling to the laptop (ADR-022) | Same engines as evaluated | Depends on the laptop's network; blocked on both available networks |
| **B. Hosted demo mode: free host + cloud engines behind the existing settings** | Fixed link, any network, laptop off; no rewrite of features | Different engines from the evaluated setup; capped free tiers; demo data goes to a cloud provider |
| C. Replace the local engines everywhere with cloud ones | One setup | Contradicts the evaluated design (privacy, zero cost, offline); would invalidate the measured results |

## Decision

**B, for the hosted evaluator demo only.** The laptop setup, the UAT and every evaluated
measurement keep the local engines.

**Engines** (`dialogue/llm.py` `GroqClient`, `voice/engines.py` `GroqASR`):
- **Replies, roleplay and grammar:** Groq's OpenAI-compatible chat API.
  - `GROQ_CHAT_MODEL` answers normal replies; `GROQ_FAST_MODEL` answers the JSON calls (grammar
    check, roleplay intent), which spreads the per-model rate limits.
  - It reports no tuned models, so every language uses the base path and the level checker
    unchanged.
  - Rate-limit and server errors become `DialogueUnavailable`, which callers already handle.
  - Hidden `<think>` reasoning is removed.
- **Speech-to-text:** Groq's Whisper (large-v3). The upload is still decoded to 16 kHz samples
  by `VOICE_DECODER`: the ASR service's `/decode`, whose model loads only for `/transcribe` and is
  never used here (ADR-018). The samples are sent as standard-library WAV with the pack's
  language.
- **Spoken replies:** unchanged; the phone's or browser's own voice.
- **Camera AR:** decided by a spike (H4). "What's this?" may use a vision-capable model choosing
  from the existing concept list. If boxes for Look & label are not reliable, AR detection stays
  a laptop feature and the hosted demo switches the `ar` flag off. It is not faked.
  **H4 result (4 Dec 2026):** boxes were reliable enough (6 of 7 labelled objects), so the hosted
  demo uses Groq's vision model in tap-to-scan mode; see ADR-025.

**Hosting** (H2): one free Render web service (no card) holds Django (gunicorn), the relay in
one-origin mode with the web export, the realtime service and the decoder, at a fixed
`*.onrender.com` link. The database stays on Supabase. Secrets (`GROQ_API_KEY`, Supabase) live only
in the host's settings.

**Data:** evaluators use demo accounts. UAT participants never use the hosted demo, so the consent
form and information sheet stay accurate.

## Consequences

- **Performance:**
  - Cloud inference is fast, but the free server sleeps after about 15 minutes idle and takes
    about a minute to wake. The app shows a "waking the server" state (H3).
  - The free API tier is rate-limited (around 30 requests per minute per model; confirm in the
    console). That is enough for a few evaluators at once, not a class.
- **Security:**
  - Unchanged JWT checks and per-user scoping (ADR-001).
  - The API key is read from the environment and never logged or put in an error. Tests check
    this.
- **Ethics and privacy:** demo accounts' messages and speech are processed by Groq. The hosted
  demo is labelled as such, and no participant data is ever sent.
- **Validity:**
  - The hosted engines differ from those evaluated, so results in the report come only from the
    laptop setup.
  - The hosted demo is the same app with cloud engines plugged in, which
    also demonstrates the swappable engine design.
- **Cost and maintainability:**
  - Free tiers with no card and no recurring cost. This is an explicit exception to
    NFR-COST-01's "no usage-capped services", for the hosted demo only.
  - No new Python dependency: `requests` is already used.
  - Free-tier terms and model names can change, so they are checked when the demo is set up.
  - The tunnel (ADR-022) remains as a fallback.

## Verification

- `backend/tests/test_groq_engines.py` (16 tests, mocked HTTP):
  - request shapes and JSON mode;
  - hidden reasoning removed;
  - 429, 5xx, bad replies and network errors mapped to the existing errors, with the key never
    in a message;
  - a missing key;
  - no tuned-model path;
  - the WAV format;
  - the transcription language.
- On setup: one live chat call and one live transcription with the developer's key.
- On the deployed demo, from a phone on mobile data with the laptop off: sign-in, chat, voice,
  review and a live room. Cold start, chat and voice latency and the level-checker pass rate go
  in `eval/results/hosted_spike.csv`.

## References

- Groq API documentation (OpenAI-compatible chat completions and audio transcriptions; free-plan
  limits).
- Render: Deploy for Free (free web services, spin-down).
- ADR-003, ADR-008, ADR-019, ADR-022.
