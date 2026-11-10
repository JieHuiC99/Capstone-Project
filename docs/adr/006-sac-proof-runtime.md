# ADR-006: A runtime that Windows Smart App Control cannot block

- **Status:** Accepted by the developer on 2026-11-10. Supervisor review pending.
- **Date:** 2026-11-10
- **Deciders:** Developer
- **Related requirements:** NFR-COMPAT-01, NFR-COST-01, NFR-SEC-01, FR-VOICE-01..03, FR-CERT-02,
  NFR-MAINT-01; limitations L-13, L-17; supersedes parts of ADR-003 and ADR-005

## Context

The development and demonstration laptop runs Windows 11 with **Smart App Control (SAC)** on.
SAC blocks native code that has no valid signature and no established reputation. Turning it off
cannot be undone without reinstalling Windows, so it stays on.

The verdicts **change from day to day**:

| Date | Blocked |
|---|---|
| 28 Oct | CTranslate2 (faster-whisper), PyAV (ADR-003, L-13) |
| 9 Nov | the virtual environments' `python.exe` launcher; `regex` (needed by Transformers) |
| 10 Nov | `pyopenjtalk` (needed by Piper's Japanese voice); `regex` loaded again |

Signature checks on 10 Nov:

| Runtime | Signed |
|---|---|
| Node, Ollama, Microsoft ONNX Runtime | Yes |
| python.org Python 3.12 (interpreter, standard-library DLLs, venv launcher) | Yes (Python Software Foundation) |
| uv's Python build | No |
| torch | No |
| `cryptography` | No |
| `psycopg` binary | No |
| fugashi/MeCab | No |

Unsigned code could stop the prototype on any given day, including a supervisor demonstration.
The laptop also has only 7.7 GB of RAM (L-17).

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. Keep the stack; retry when blocked | No work | Not reliable: a demo or UAT session can fail without warning |
| B. Turn SAC off | Everything runs | Irreversible without reinstalling Windows; lowers security on the student's own machine |
| **C. Signed interpreter + pure-Python core; speech only where it can't be blocked** | Core can't be blocked; much less RAM and disk | Laptop speech recognition is no longer guaranteed; some libraries replaced |

## Decision

Adopt **Option C**.

1. **Interpreter:** official python.org CPython 3.12 (signed), venv `capstone-core`. Tools are run as
   `python -m …` (pip's small console launchers are unsigned).
2. **Core dependencies: pure Python only** (`backend/requirements.in`). Replacements:
   - **Login tokens:** the ES256 signature is checked with pure-Python `ecdsa` against the project's
     JWKS (fetched with `requests`, cached 10 min). PyJWT still validates `exp`, `aud`, `iss` and the
     required claims, each enabled explicitly. RS256 is no longer accepted (Supabase signs with ES256;
     verified on the real project's JWKS).
   - **Japanese tokeniser:** fugashi/MeCab replaced by **janome** (IPADIC), behind `core/japanese.py`.
     Grammar rules, tappable words, furigana and kana CER all use it.
   - **Database for local demos:** SQLite from the standard library. The Postgres driver moves to
     `requirements-postgres.txt` (CI and later deployment to Supabase).
3. **Speech:**
   - **Speech output:** the phone's own text-to-speech (`expo-speech`, part of Expo Go), so nothing runs
     on the laptop.
   - **Speech input (Whisper) and server speech (Piper):** stay implemented, but are **off by default**
     (`VOICE_ASR_ENABLED`, `VOICE_SERVER_TTS_ENABLED`). `GET /api/features/` tells the app what is on;
     the microphone is hidden when it is off.
4. **Free-text similarity:** pure kana similarity by default. The Japanese BERT hybrid is opt-in
   (`CERT_SIMILARITY`).
5. **No firewall or security setting is changed** (developer's requirement, 10 Nov). Django
   listens on 127.0.0.1 only. The phone reaches it through `scripts/api-relay.mjs`, a relay using
   only Node's built-in `http` module, under Node's own pre-existing inbound rule. Ollama also
   listens on localhost only. An earlier run that bound Django to 0.0.0.0 caused Windows to create
   inbound rules for Python 3.12; the developer removed them.
6. **Checking a machine:** `python manage.py sac_check` lists every native module the core loads, with
   its signature status, and fails on any unsigned one.

## Consequences

- **Reliability:** on 10 Nov the core API loaded 16 native files, all signed by the Python Software
  Foundation; 259 tests pass on the signed interpreter.
- **Memory and disk:**
  - no torch in the core process;
  - demo RAM about 2.4 GB (Ollama + Django + Metro) instead of 4–5 GB;
  - the core venv is 291 MB (janome's dictionary is ~200 MB) instead of 1.5 GB.
- **Voice requirements:**
  - FR-VOICE-02 (spoken replies) is met on the phone.
  - FR-VOICE-01/03/04 (speech input, scoring) depend on Whisper, which is available only where it can
    load. The evaluation (NFR-ACC-01, NFR-PERF-01) needs a machine where it does, or speech input
    switched on when SAC allows. This is recorded as a limitation, not hidden.
  - Device TTS quality and voices vary by phone (NFR-ACC-02 MOS rates what participants actually hear).
- **Japanese processing:**
  - IPADIC tags differ from UniDic; an adapter maps them, plus a regex fallback for na-adjectives the
    tokeniser splits (静かい).
  - Kana readings of misrecognised nonsense words can differ (e.g. 好 read as ヨシミ), so CER for
    wrong transcripts is slightly harsher than in the 28 Oct spike, which used UniDic.
  - All CER reported from now on uses the same janome normaliser; spike figures stay labelled as UniDic.
- **Security:** same checks as before. Signature verification is pure Python (constant curve P-256,
  SHA-256, raw r‖s per RFC 7518 §3.4); 6 new tests cover tampering, unknown keys, truncated
  signatures, RS256 refusal, JWKS outage (503) and caching.
- **Cost:** zero; `ecdsa` (MIT) and janome (Apache-2.0) are free.

## Verification

- `python -m pytest` on `capstone-core` (259 passed, 2 PostgreSQL-only skipped);
  `python manage.py sac_check` → all native files signed.
- On the phone: spoken replies via device TTS; microphone hidden while `speech_input` is false.

## References

- Microsoft: Smart App Control overview (developer documentation).
- RFC 7518 §3.4 (ECDSA in JWS); Supabase JWT signing keys documentation.
- ADR-003 (model placement), ADR-005 (audio pipeline), L-13, L-17.
