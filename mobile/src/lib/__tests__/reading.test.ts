import { lineText, type ReadToken } from "../reading";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

const token = (surface: string, space = false): ReadToken => ({
  surface,
  base: surface,
  reading: "",
  addable: true,
  space,
  known: false,
});

describe("FR-READ-01 mined sentence text", () => {
  test("test_FR_READ_01_japanese_line_joins_without_spaces", () => {
    expect(lineText([token("写真"), token("を"), token("撮り"), token("ました"), token("。")])).toBe("写真を撮りました。");
  });

  test("test_FR_READ_01_english_line_keeps_word_spaces", () => {
    expect(lineText([token("I", true), token("take", true), token("the", true), token("bus"), token(".")])).toBe(
      "I take the bus.",
    );
  });
});
