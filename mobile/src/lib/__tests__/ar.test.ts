import { tagLabel, wordSheetModel, type ArItem, type ArTag } from "../ar";

jest.mock("expo-file-system", () => ({ File: class {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("../api", () => ({ apiFetch: jest.fn(), accessToken: jest.fn() }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://test" } }));

const cat: ArItem = {
  id: 1,
  expression: "猫",
  reading: "ねこ",
  meaning: "cat",
  english: "cat",
  concept: "cat",
  language: "Japanese",
  level: "N5",
  source: "course",
};

const tag: ArTag = {
  class_id: 15,
  concept: "cat",
  english: "cat",
  score: 0.9,
  box: [0, 0, 10, 10],
  item: cat,
  status: "new",
  card_id: null,
};

describe("FR-AR-01 screen-reader labels", () => {
  test("test_FR_AR_01_tag_label_reads_word_reading_english_and_status", () => {
    expect(tagLabel(tag, false)).toBe("猫, ねこ, cat. New word. Double tap for details.");
  });

  test("test_FR_AR_03_hidden_tag_does_not_give_the_word_away", () => {
    expect(tagLabel(tag, true)).not.toContain("猫");
    expect(tagLabel(tag, true)).not.toContain("cat");
  });
});

describe("FR-AR-01/04 word sheet", () => {
  test("test_FR_AR_01_sheet_shows_word_reading_english_language_and_exam_badge", () => {
    const m = wordSheetModel(cat, "new");
    expect(m).toMatchObject({
      title: "猫",
      reading: "ねこ",
      meaningLabel: "Meaning",
      english: "cat",
      language: "Japanese",
      badge: "Exam list · N5",
      canSave: true,
      saveLabel: "Save to my review deck",
    });
  });

  test("test_FR_AR_01_saving_is_offered_only_for_a_new_word", () => {
    expect(wordSheetModel(cat, "learning")).toMatchObject({ canSave: false, saveLabel: "In your deck · Learning" });
    expect(wordSheetModel(cat, "known").canSave).toBe(false);
    expect(wordSheetModel(cat, "new", true).saveLabel).toBe("Saving…");
  });

  test("test_FR_AR_04_around_me_words_are_marked_beyond_the_exam_list", () => {
    const tablet = { ...cat, expression: "タブレット", reading: "タブレット", source: "around_me" as const };
    const m = wordSheetModel(tablet, "new");
    expect(m.badge).toBe("Around me · beyond the exam list");
    expect(m.reading).toBeNull(); // the same as the word: not repeated
  });

  test("test_FR_AR_01_english_course_meaning_is_labelled_malay", () => {
    const en = { ...cat, expression: "cat", reading: "", meaning: "kucing", language: "English", level: "A1" };
    expect(wordSheetModel(en, "new")).toMatchObject({ meaningLabel: "Meaning (Malay)", reading: null });
  });
});
