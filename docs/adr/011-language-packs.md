# ADR-011: Language packs (Japanese, Korean, Mandarin, English)

- **Status:** Accepted by the developer on 2026-11-12.
- **Date:** 2026-11-12
- **Deciders:** Developer
- **Related requirements:** FR-LANG-01 (architecture), FR-LANG-02..04 (Korean, Mandarin, English packs),
  FR-CONT-*, FR-CHAT-*, FR-VOICE-*, FR-CERT-*, FR-RP-*; limitation L-14

> **Update, 23 Dec 2026:** the UAT was open to all four courses. Participants tried Mandarin (14), Japanese (13),
> Korean (6) and English (4), so the results are not limited to Japanese as planned below.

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
content, rules and testing with about 8 weeks left.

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

## Implementation (12 Nov 2026)

| Pack | Commit | Content (authored, see `backend/content/<code>/SOURCES.md`) | Rules | Speech score | Tests |
|---|---|---|---|---|---|
| Korean (K1, K2) | fde5414 | 157 words, 9 Hangul lessons (46 letters), 20 sentences, café roleplay, 12 grammar + 4 translation items | 은/는, 이/가, 을/를, 와/과, (으)로, 이에요/예요 after a known noun | jamo CER | 34 |
| Mandarin (H1, H2) | 0734431 | 176 words with measure words, 10 pinyin/tone lessons (41 units), 20 sentences, café roleplay, 12 + 4 items | missing measure word, 二/两, 是 + adjective | toneless-pinyin CER | 31 |
| English (A1, A2) | 6f124de | 185 words glossed in Malay, 20 sentences, café roleplay, 12 + 4 items; no alphabet lessons | a/an, third-person -s, be + bare verb | WER | 32 |

- **Loading:** `python manage.py seed_language <code>` loads a pack's folder. Mock questions and
  alphabet lessons are read from it at run time.
- **New dependencies:** `jieba` and `pypinyin` (MIT, pure Python). `sac_check` is unchanged.
- **Licences:** no third-party list was copied, so no licence verification was needed. The
  candidates (NIKL, open HSK lists, NGSL) were not used.
- **Roleplay:** patterns written in Latin letters now match whole words, ignoring case.
- **Still open:**
  - speech input for the new languages (L-27);
  - native-speaker review of the content (L-28);
  - narrow rules (L-29);
  - tones (L-30);
  - Korean replies from the small model (L-31).
