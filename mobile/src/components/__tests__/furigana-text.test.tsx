import { fireEvent, render, screen } from "@testing-library/react-native";

import { FuriganaText } from "../furigana";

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
});
