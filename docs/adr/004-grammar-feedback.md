# ADR-004: How grammar feedback is produced for Japanese learner messages

- **Status:** Accepted by the developer on 2026-11-06. Supervisor review pending.
- **Date:** 2026-11-06
- **Deciders:** Developer; supervisor review pending
- **Related requirements:** FR-CHAT-02, NFR-COST-01, NFR-PRIV-01; limitation L-03

## Context

FR-CHAT-02 requires corrective grammar feedback on every learner message. The
proposal names a LanguageTool cross-check as the mitigation for misleading AI
feedback (Table 4.2, 4.4.3).

The inference spike (28 Oct 2026, `eval/results/spike_languagetool.csv`)
checked 10 typical N5/N4 learner errors with LanguageTool 6.6 (ja-JP). It
flagged **1 of 10**, the i-adjective + な error. It raised no false alarms on the
corrected sentences. LanguageTool's Japanese rules target native writing
(style, kanji usage), not beginner grammar, so it cannot carry FR-CHAT-02.

The dialogue model chosen in ADR-003 (Qwen2.5-1.5B on CPU) can be asked to
correct a sentence. Small models, however, sometimes invent errors, miss real
ones or reply in another language (L-14). Feedback from a model alone is hard
to verify and hard to defend.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. LanguageTool (as proposed) | Deterministic; open source; already self-hostable | Caught 1/10 beginner errors; needs Java running beside Django |
| B. LLM prompt only | Broad coverage; one call; no rule maintenance | Unverifiable; 1.5B model may invent or miss errors; adds ~1–2 s |
| C. Curated rules only | Deterministic, unit-testable, explainable, instant | Only catches patterns on the list |
| **D. Hybrid: curated rules + constrained LLM check** | Rules give precise, tested feedback for common N5/N4 errors; the LLM covers what the rules miss; each item is tagged with its source | Two mechanisms to maintain; LLM part still unverifiable per message |

## Decision

Adopt **Option D**.

1. **Rules.** A list of common N5/N4 error patterns, stored as data and matched
   with regular expressions. Each rule has an ID, error category, pattern,
   suggested fix and a short English explanation. Categories:
   - double copula (だです);
   - i-adjective past (〜いでした) and i-adjective + な before a noun;
   - na-adjective with い (静かい);
   - を with motion verbs (学校を行く);
   - で with 住む;
   - polite/plain form mixed in one message.

   The rules are written from published descriptions of common beginner error
   categories. The 10 spike sentences are a **development set**: they informed
   the categories, so they are not used as the final test set.
2. **LLM check.** The message is sent to the dialogue model with a constrained
   prompt that must return JSON: `{"errors": [{"span", "fix", "explain"}]}`.
   - Output is parsed defensively.
   - Invalid JSON, a span that is not in the message, or a fix identical to the
     span is discarded. When that happens, only the rule results are shown.
3. **Merge.** Rule findings come first. LLM findings that overlap a rule's span
   are dropped. Every item records its `source` (`rule` or `llm`), so the app
   can mark AI-generated feedback as less certain. Learners can report wrong
   feedback (FR-CHAT-04).

## Consequences

- **Performance:** rules take under 1 ms. The LLM check adds one model call
  (about 1–2 s on CPU, ADR-003) to text chat. In the voice pipeline (Sprint 4)
  it can run after the spoken reply, so it does not add to NFR-PERF-01.
- **Accuracy:** on rule categories, detection is deterministic and covered by
  unit tests. Overall detection rate is measured with `eval/grammar_eval.py`
  (rules only, LLM only, hybrid) on a held-out error set the developer writes
  and verifies. False alarms are measured on the corrected sentences. The
  FR-CHAT-02 target is fixed from that result.
- **Security and privacy:** everything runs locally; no learner text leaves
  the machine.
- **Usability:** rule feedback names the error and the fix in plain English.
  LLM feedback is labelled "AI suggestion".
- **Cost and maintainability:** zero cost. LanguageTool and Java are no longer
  needed at run time. New rules are data entries with a test each.
- **Report corrections:** proposal 4.4.3 and Table 4.2 must be revised. The
  LanguageTool cross-check is replaced by curated rules, source labelling and
  in-app reporting, with the spike result as justification.

## Verification

- Unit tests for every rule: one positive and one negative example
  (`test_FR_CHAT_02_*`).
- `eval/grammar_eval.py` → `eval/results/grammar_detection.csv`: detection
  rate and false-alarm rate for each method, with n. Final figures use the
  held-out set the developer has verified.

## References

- Spike: `eval/spike/spike_languagetool.py`, `eval/results/spike_languagetool.csv`.
- Proposal sections 3.5.2, 4.4.3 and Table 4.2.
- ADR-003 (dialogue model and runtime).
