# Limitations Log

A running record of limitations found during development. It feeds the
limitations discussion in the Results chapter and the justified future work in
Chapter 5. Add entries as they are discovered; do not delete them. Mark them
resolved instead.

| ID | Date found | Area | Limitation | Impact | Mitigation / future work | Status |
|---|---|---|---|---|---|---|
| L-01 | 14 Oct 2026 | Hardware | The development laptop has no NVIDIA GPU (Intel Iris Xe) and 7.7 GB RAM. | Running ASR, a dialogue model and TTS together locally may exceed the 3–5 s round-trip target (NFR-PERF-01) and the available memory. | Phase 3 spike measures each stage on this hardware; options compared in ADR-003. | Open |
| L-02 | 14 Oct 2026 | Content | The JLPT has not published official content specifications since 2010; N5–N4 content comes from community lists. | Coverage approximates, but cannot guarantee, real exam content. | Record source and licence for every item (FR-CONT-01); state the limitation in the report. | Open |
| L-03 | 14 Oct 2026 | Grammar feedback | LanguageTool's Japanese rule coverage is unverified. | The grammar cross-check that mitigates misleading AI output (Table 4.2) may be weaker than the proposal claims. | Test against verified N5/N4 learner errors in Phase 3; revise the mitigation or the claim. | Open |
| L-04 | 14 Oct 2026 | ASR | ASR accuracy is known to drop on non-native, accented speech (Feng et al., 2021). | Scores may under- or over-state a learner's real performance. | Report CER by proficiency (NFR-ACC-01); set feedback thresholds conservatively. | Open |
| L-05 | 14 Oct 2026 | Evaluation | UAT uses a small, non-probability sample (10–15 learners). | Results indicate usability and perceived usefulness, not generalisable effectiveness. | Report n, SD and confidence intervals; avoid causal claims. | Open |
| L-06 | 14 Oct 2026 | Evaluation | FSRS retention needs reviews spread over days, but UAT sessions are short. | NFR-EVAL-01 may rest on few reviews. | Ask for a 7–10 day participant window; collect the developer's own review log from Week 5; report n and CI. | Open |
| L-07 | 14 Oct 2026 | Models | Only pretrained models are used; no fine-tuning within the project. | Linguistic accuracy is bounded by the chosen models. | Model choice justified in ADRs; fine-tuning listed as future work. | Open |
| L-08 | 14 Oct 2026 | Licensing | XTTS-v2 model weights are believed to use a non-commercial licence (the code is MPL-2.0). | Acceptable for a non-commercial prototype; limits reuse. To verify in Phase 3. | Verify the licence; state code and weight licences separately in the report. | To verify |
| L-09 | 14 Oct 2026 | TTS | Piper (the proposal's TTS fallback) may not offer a Japanese voice. | The fallback path may not exist for Japanese. To verify in Phase 3. | Verify; if confirmed, propose a Japanese-capable fallback in an ADR. | To verify |
| L-10 | 14 Oct 2026 | Connectivity | Speech recognition, synthesis and conversation run on the server. | The app needs a stable connection for AI features. | Offline cached review is a Could (FR-FSRS-05). | Open |
| L-11 | 14 Oct 2026 | Tooling | `npm audit` reports 29 advisories (11 moderate, 18 high) in packages installed by the Expo SDK 57 template. | Mostly development tooling; `npm audit fix --force` would break SDK version alignment. | Re-check after each SDK patch with `npx expo install --check`; never ship dev tooling in the app. | Open |
