import { readingFor, toHiragana } from "../furigana";

// Tokens as returned by the backend tokeniser (dialogue/words.py): reading is the dictionary form's.
const token = (surface: string, base: string, reading: string) => ({ surface, base, reading });

describe("FR-UI-01 furigana readings", () => {
  test.each([
    ["映画", "映画", "えいが", "えいが"],
    ["見", "見る", "みる", "み"],
    ["行っ", "行く", "いく", "いっ"],
    ["食べ", "食べる", "たべる", "たべ"],
    ["飲み", "飲む", "のむ", "のみ"],
    ["晩ご飯", "晩ご飯", "ばんごはん", "ばんごはん"],
  ])("test_FR_UI_01_%s reads %s", (surface, base, reading, expected) => {
    expect(readingFor(token(surface, base, reading))).toBe(expected);
  });

  test("test_FR_UI_01_no_reading_for_kana_or_katakana_words", () => {
    expect(readingFor(token("コーヒー", "コーヒー", "コーヒー"))).toBeNull();
    expect(readingFor(token("を", "を", "を"))).toBeNull();
  });

  test("test_FR_UI_01_katakana_readings_shown_in_hiragana", () => {
    expect(toHiragana("ガッコウ")).toBe("がっこう");
    expect(readingFor(token("学校", "学校", "ガッコウ"))).toBe("がっこう");
  });

  test("test_FR_UI_01_unmatchable_conjugation_shows_nothing", () => {
    // Surface does not start with the kanji stem of the base form: no guess.
    expect(readingFor(token("来", "来る", ""))).toBeNull();
    expect(readingFor(token("居", "いる", "いる"))).toBeNull();
  });
});

describe("FR-UI-01 surface readings from the server (ADR-006)", () => {
  test("test_FR_UI_01_surface_reading_is_used_when_present", () => {
    expect(readingFor({ surface: "飲み", base: "飲む", reading: "のむ", surface_reading: "ノミ" })).toBe("のみ");
    expect(readingFor({ surface: "来", base: "来る", reading: "くる", surface_reading: "キ" })).toBe("き");
  });
});
