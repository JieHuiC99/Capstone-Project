import { tagLabel, type ArTag } from "../ar";

jest.mock("expo-file-system", () => ({ File: class {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("../api", () => ({ apiFetch: jest.fn(), accessToken: jest.fn() }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://test" } }));

const tag: ArTag = {
  class_id: 15,
  score: 0.9,
  box: [0, 0, 10, 10],
  item: { id: 1, expression: "猫", reading: "ねこ", meaning: "cat" },
  status: "new",
  card_id: null,
};

describe("FR-AR-01 screen-reader labels", () => {
  test("test_FR_AR_01_tag_label_reads_word_reading_meaning_and_status", () => {
    expect(tagLabel(tag, false)).toBe("猫, ねこ, cat. New word. Double tap to hear it and save it.");
  });

  test("test_FR_AR_03_hidden_tag_does_not_give_the_word_away", () => {
    expect(tagLabel(tag, true)).not.toContain("猫");
    expect(tagLabel(tag, true)).not.toContain("cat");
  });
});
