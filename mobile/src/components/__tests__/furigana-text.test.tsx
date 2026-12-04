import { fireEvent, render, screen } from "@testing-library/react-native";

import { FuriganaText } from "../furigana";

/** The right-hand gap after a word: the margin on the nearest ancestor that sets one. */
function gapAfter(word: string): number | undefined {
  for (let node = screen.getByText(word).parent; node; node = node.parent) {
    const margin = [node.props.style].flat(Infinity).find((s) => s?.marginRight)?.marginRight;
    if (margin !== undefined) return margin;
  }
  return undefined;
}

const tokens = [
  { surface: "映画", base: "映画", reading: "えいが", pos: "名詞", addable: true, space: false },
  { surface: "を", base: "を", reading: "を", pos: "助詞", addable: false, space: false },
  { surface: "見", base: "見る", reading: "みる", pos: "動詞", addable: true, space: false },
  { surface: "ました", base: "ます", reading: "ます", pos: "助動詞", addable: false, space: false },
];

describe("FR-UI-01 / FR-CHAT-03 partner text", () => {
  test("test_FR_UI_01_readings_shown_above_kanji_only", async () => {
    await render(<FuriganaText tokens={tokens} />);
    expect(screen.getByText("えいが")).toBeTruthy();
    expect(screen.getByText("み")).toBeTruthy();
    expect(screen.queryByText("を", { exact: true })).toBeTruthy(); // the word itself
    expect(screen.getAllByText("を")).toHaveLength(1); // no reading over kana
  });

  test("test_FR_CHAT_03_tapping_a_word_offers_it_for_flashcards", async () => {
    const onWord = jest.fn();
    await render(<FuriganaText tokens={tokens} onWord={onWord} />);
    await fireEvent.press(screen.getByText("映画"));
    expect(onWord).toHaveBeenCalledWith(tokens[0]);
    await fireEvent.press(screen.getByText("ました")); // not addable: no handler
    expect(onWord).toHaveBeenCalledTimes(1);
  });

  test("test_FR_CHAT_03_korean_words_are_spaced_apart", async () => {
    const ko = [
      { surface: "어서오세요", base: "어서오세요", reading: "", pos: "verb", addable: true, space: true },
      { surface: "몇", base: "몇", reading: "", pos: "noun", addable: true, space: true },
      { surface: "분이세요", base: "분", reading: "", pos: "noun", addable: true, space: false },
    ];
    await render(<FuriganaText tokens={ko} fontSize={20} />);
    expect(gapAfter("어서오세요")).toBe(6);
    expect(gapAfter("몇")).toBe(6);
    expect(gapAfter("분이세요")).toBeUndefined(); // nothing after the last word
  });

  test("test_FR_UI_01_japanese_words_stay_unspaced", async () => {
    await render(<FuriganaText tokens={tokens} />);
    for (const t of tokens) expect(gapAfter(t.surface)).toBeUndefined();
  });
});
