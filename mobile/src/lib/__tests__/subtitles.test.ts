import type { Conversation } from "../chat";
import { readingToggle, untranslated, withTranslations } from "../subtitles";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

const conversation = {
  id: 3,
  mode: "chat",
  scenario: null,
  state: "",
  completed_at: null,
  created_at: "",
  updated_at: "",
  transcript: [
    { role: "assistant", text: "こんにちは。", translation: "Hello.", model: "authored", latency_ms: 0, filter: "authored", created_at: "" },
    { role: "user", text: "こんにちは。", feedback: [], created_at: "" },
    { role: "assistant", text: "げんきですか。", model: "m", latency_ms: 1, filter: "ok", created_at: "" },
  ],
} as unknown as Conversation;

describe("FR-CHAT-11 subtitles in Talk with Lotl", () => {
  test("test_FR_CHAT_11_only_lotls_lines_without_a_translation_are_fetched", () => {
    expect(untranslated(conversation)).toEqual([2]);
    const done = withTranslations(conversation, { 2: "How are you?", 1: "ignored" });
    expect(untranslated(done)).toEqual([]);
    expect((done.transcript[2] as { translation?: string }).translation).toBe("How are you?");
    expect("translation" in done.transcript[1]).toBe(false); // never on the learner's own lines
  });

  test("test_FR_CHAT_11_the_reading_switch_matches_the_course", () => {
    expect(readingToggle({ target_language: "ja", romanization: { ja: true }, show_furigana: true })).toMatchObject({ label: "Romaji", on: true });
    expect(readingToggle({ target_language: "ko", romanization: {}, show_furigana: true })).toMatchObject({ label: "Romanization", on: false });
    // Chinese pinyin follows the furigana switch until the learner sets it.
    expect(readingToggle({ target_language: "zh", romanization: {}, show_furigana: true })?.on).toBe(true);
    expect(readingToggle({ target_language: "en", romanization: {}, show_furigana: true })).toBeNull();
    const ko = readingToggle({ target_language: "ko", romanization: { ja: true }, show_furigana: true })!;
    expect(ko.changes(true)).toEqual({ romanization: { ja: true, ko: true } });
  });
});
