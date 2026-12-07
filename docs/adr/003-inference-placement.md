# ADR-003: Where the voice pipeline's models run

- **Status:** Accepted by the developer on 2026-11-06. No separate supervisor
  sign-off is needed (requirements v0.18 baseline; Q11 closed). Learner-speech CER from the developer's
  recordings is still to be measured (see Verification).
- **Date:** 2026-10-28 (proposed); 2026-11-06 (accepted)
- **Deciders:** Developer; supervisor review pending (requirements Q3, Q4)
- **Related requirements:** NFR-PERF-01, NFR-PERF-02, NFR-ACC-01, NFR-COST-01,
  NFR-PRIV-01, FR-VOICE-01..03, FR-CHAT-01, FR-CHAT-02

## Context

The voice round trip must take ≤ 5 s (target 3–5 s) from the end of the
learner's utterance to spoken feedback (proposal 3.7.3). The stack has to be
free, with no recurring cost and no usage-capped services (Table 3.2).

The only development and demo machine is a laptop with an Intel i5-1240P,
7.7 GB RAM and Intel Iris Xe graphics. It has **no NVIDIA GPU**, so all
inference runs on the CPU. Windows **Smart App Control** is on, and it blocks
native libraries without established reputation: CTranslate2 (and therefore
faster-whisper) and PyAV failed to load. This ADR does not change that
security setting.

A throwaway spike (`eval/spike/`) measured each stage on this laptop:

- Each figure is the median of timed runs after a warm-up; model load time is
  recorded separately.
- Results are in `eval/results/spike_*.csv`.
- Package versions are in `eval/spike/requirements-spike.lock.txt`.

## Measurements (28 Oct 2026, CPU only)

| Stage | Candidate | Median | Notes |
|---|---|---|---|
| ASR | Whisper tiny (Transformers) | 0.9 s | kana CER 0.20 on synthetic speech; hallucinated "ご視聴" |
| ASR | **Whisper base (Transformers)** | **1.6 s** | kana CER 0.06 on synthetic speech |
| ASR | Whisper small (Transformers) | 4.7 s | kana CER 0.00 on synthetic speech |
| Dialogue | **Qwen2.5-1.5B, Ollama Q4_K_M** | **1.5 s** (p90 2.3 s) | 48-token cap |
| Dialogue | Qwen2.5-3B, Ollama Q4_K_M | 1.9 s (p90 2.7 s) | mixes English and Chinese into replies |
| Dialogue | Qwen2.5-0.5B, Transformers fp32 | 6.3 s (p90 11.3 s) | 4× slower than Ollama with a 3× smaller model |
| TTS | **Piper ja_JP-hi_fi_captain-medium** | **0.25–0.8 s** | RTF 0.07–0.15; ~0.3 GB RAM |
| TTS | Coqui XTTS-v2 | **22–31 s** | RTF 3.5–9.0; ~1.6 GB RAM |
| Grammar check | LanguageTool 6.6 (ja-JP) | — | caught **1 of 10** typical N5/N4 errors; no false alarms |

The ASR figures come from Piper-generated audio of the five reference
sentences. That is a timing proxy only; CER on learner speech needs the
developer's recordings.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| **A. Everything local on the laptop's CPU** (Whisper base + Qwen2.5-1.5B via Ollama + Piper) | Zero cost; no usage caps; voice data never leaves the machine (privacy, PDPA); estimated 3.4–3.9 s compute per turn | Small model's Japanese quality is weak; no headroom for larger models; ties the demo to one laptop |
| B. Local GPU | Would allow Whisper small and larger dialogue models within budget | No GPU available; a faculty machine is unconfirmed (Q3) |
| C. Free hosted inference (Colab, Kaggle, HF ZeroGPU, free API tiers) | Faster hardware or better models | Usage-capped (violates NFR-COST-01); sessions expire, so not a stable API; sends learners' voice to third parties (NFR-PRIV-01) |
| D. Keep XTTS-v2 as primary TTS | Matches the proposal; higher-quality voice | 22–31 s per sentence on this CPU, which alone is 4–6× the whole budget |

## Decision

Adopt **Option A**, with three stack changes:

1. **TTS:** **Piper** (`ja_JP-hi_fi_captain-medium`) becomes the primary
   engine. XTTS-v2 is dropped from the real-time path. It may be used offline
   to pre-generate fixed audio (e.g. roleplay lines), subject to its
   non-commercial CPML licence.
2. **Dialogue runtime:** serve the model through **Ollama** (llama.cpp,
   quantised) instead of HF Transformers. The default is **Qwen2.5-1.5B**,
   with 3B kept as an option if a quality check justifies its extra latency.
3. **ASR:** run **Whisper base** through **HF Transformers**. faster-whisper
   is blocked on the target machine.

Stream the dialogue output into TTS sentence by sentence, so speech starts
before the full reply has been generated (this lowers perceived latency).

## Consequences

- **Performance:** estimated compute is 3.4–3.9 s per turn (warm), before
  network transfer from the phone (~0.2–0.5 s on LAN). Measured end to end on
  the phone in Sprint 4 (NFR-PERF-01). Models must be kept warm: cold starts
  are 7–75 s.
- **Accuracy and quality:**
  - Whisper base's CER on learner speech is still unmeasured (NFR-ACC-01).
  - The 1.5B/3B models ignore the N5 instruction at times and code-switch into
    English and Chinese. This reinforces the human-authored roleplay bounds
    and calls for an output filter (e.g. reject replies containing Latin or
    Chinese-only sentences).
- **Grammar feedback:** LanguageTool cannot carry FR-CHAT-02 for Japanese
  (1/10). A separate decision in Sprint 3 must choose an alternative (e.g. a
  constrained LLM prompt checked against a curated N5/N4 error list), and the
  report must revise the proposal's mitigation claim (4.4.3).
- **Security and privacy:** all audio and text stay on the developer's
  machine; no third-party processing.
- **Cost:** zero; all components are free and open source. Licences:
  - Piper code and voice: verify the voice's model card before release.
  - Qwen2.5-1.5B: Apache-2.0.
  - Whisper: MIT.
  - Ollama: MIT.
- **Report corrections:** Table 3.2 (XTTS weights are under the CPML, not
  MPL-2.0); TTS choice (Piper instead of XTTS) and runtime (Ollama), as
  justified deviations.

## Verification

- Re-run `eval/spike/spike_asr.py` on the developer's recordings to measure
  learner-speech CER, and confirm Whisper base is acceptable.
- Sprint 4: measure the phone-to-phone round trip per stage, p50/p90 over at
  least 30 utterances (NFR-PERF-01).
- Repeat the dialogue quality rating, with the developer rating each reply,
  before choosing between 1.5B and 3B.

## References

- Spike scripts and CSVs: `eval/spike/`, `eval/results/spike_*.csv`.
- Radford et al. (2023), Whisper; Coqui XTTS-v2 model card (CPML); Piper voices
  (rhasspy/piper-voices); Qwen2.5 model cards.
