import { parseWordList } from "../tutoring";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

describe("FR-TUTOR-02 word lists from a tutor", () => {
  test("test_FR_TUTOR_02_one_word_per_line_with_optional_meaning", () => {
    expect(parseWordList("犬 - dog\n猫\n\n  学校 – school  ")).toEqual([
      { expression: "犬", meaning: "dog" },
      { expression: "猫", meaning: "" },
      { expression: "学校", meaning: "school" },
    ]);
  });

  test("test_FR_TUTOR_02_hyphenated_words_are_kept_whole", () => {
    expect(parseWordList("well-known - famous")).toEqual([{ expression: "well-known", meaning: "famous" }]);
  });
});
