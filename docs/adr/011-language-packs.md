# ADR-011: Language packs (Japanese, Korean, Mandarin, English)

- **Status:** Accepted by the developer on 2026-11-12. **Scope change: supervisor approval pending.**
- **Date:** 2026-11-12
- **Deciders:** Developer
- **Related requirements:** FR-LANG-01 (architecture), FR-LANG-02..04 (Korean, Mandarin, English packs),
  FR-CONT-*, FR-CHAT-*, FR-VOICE-*, FR-CERT-*, FR-RP-*; limitation L-14

## Context

The proposal scopes a **Japanese (JLPT N5–N4) demo** and claims the architecture is language-agnostic. On
12 Nov the developer asked to also **teach Korean, Mandarin Chinese and English**.

Before this change, Japanese was wired in throughout:
- the tokenizer (janome) behind `core/japanese.py`;
- grammar rules (`dialogue/grammar.py`);
- the kana-normalised CER (`voice/kana.py`);
- the reply language filter (`dialogue/filters.py`);
- the prompts (`dialogue/prompts.py`);
- the level choices (N5/N4).

**Conflict with the proposal:** adding three target languages is a scope change, and it roughly triples
content, rules and testing with about 8 weeks left. It needs the supervisor's agreement.

## Decision

1. **One `LanguagePack` interface** (`backend/core/languages/`): tokens, surfaces, grammar rules, speech
   feedback, reply filter, chat prompt, strict note, fallback reply, grammar LLM prompt, TTS locale and
   Whisper language.
   - **Japanese is the first pack.** It wraps the existing modules unchanged, so all Japanese behaviour and
     tests are untouched.
2. **Levels identify the language:**

   | Language | Levels |
   |---|---|
   | Japanese | N5, N4 (JLPT) |
   | Korean | K1, K2 (TOPIK I) |
   | Chinese | H1, H2 (HSK) |
   | English | A1, A2 (CEFR) |

   Every level code is two characters and belongs to one language (`LANGUAGE_LEVELS`), so items,
   scenarios, practice sentences and mock tests need no new language column.
3. **Learner state:** `Profile.target_language` (ja/ko/zh/en) is new. Switching language clears a level
   from another language, so the app asks for a level again.
   - `Conversation.language` is set when a chat or roleplay starts; free chats resume per language.
   - Review cards, practice sentences, scenarios, mock-test top-ups and the language-specific stats are
     all filtered to the learner's language.
   - The streak and badges stay global: they measure the study habit.
4. **Availability:** a language can be chosen only once its pack is installed (`is_available`);
   `GET /api/languages/` lists the packs, their levels and whether content is seeded.
5. **Speech on the phone:** `speakIn(locale, …)` chooses a device voice for the exact language (region
   preferred: zh-CN over zh-TW) and stays silent without one; never another language (extends the
   11 Nov fix).
6. **Evaluation stays Japanese:** UAT, SUS, retention and CER are reported for Japanese. Other packs are
   verified functionally (tests per pack) plus a small synthetic speech smoke test each, and are reported
   as a demonstration of the architecture, not as evaluated with learners.
7. **Constraints kept:**
   - pure-Python dependencies only (Smart App Control);
   - openly licensed content, with provenance per item;
   - zero cost; local models.

## Consequences

- The proposal's language-agnostic claim becomes demonstrable, with tests at the seams
  (`tests/test_languages.py`: per-language review queue, chats, scenarios, mock tests, profile rules).
- **Risks:**
  - per-language content and rule quality;
  - Qwen2.5-1.5B is weaker in Korean;
  - the speech service sidecar currently runs Whisper with Japanese fixed; it needs a per-request
    language for the other packs.

  All are recorded as limitations when the packs land.
- The Japanese suite was unchanged after the refactor (362 tests) before the new tests were added.
