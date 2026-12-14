import { fireEvent, render, screen } from "@testing-library/react-native";

import { addWord } from "@/lib/chat";
import { WordCard } from "@/world/hud";

jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/chat", () => ({ addWord: jest.fn() }));
jest.mock("@react-three/fiber", () => ({ useThree: jest.fn() }));
const mockUpdate = jest.fn(() => Promise.resolve());
let mockProfile: object | null = null;
jest.mock("@/providers/profile-provider", () => ({
  useOptionalProfile: () => (mockProfile ? { profile: mockProfile, update: mockUpdate } : null),
}));

const bakery = { id: "bakery", expression: "パン屋", reading: "パンや", meaning: "bakery" };

describe("FR-WORLD-03 save a world word to the flashcards", () => {
  beforeEach(() => jest.clearAllMocks());

  test("Save to cards adds the word with its reading and meaning", async () => {
    (addWord as jest.Mock).mockResolvedValue({ created: true, from_bank: false, card: { meaning: "bakery" } });
    await render(<WordCard word={bakery} onClose={jest.fn()} testID="street-word" />);
    expect(screen.getByText("パンや")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Save パン屋 to my cards"));
    expect(addWord).toHaveBeenCalledWith("パン屋", "パンや", "bakery");
    expect(await screen.findByText("Saved to your cards")).toBeTruthy();
    expect(screen.queryByText("Save to cards")).toBeNull(); // no second tap
  });

  test("a word already in the cards says so instead of adding it twice", async () => {
    (addWord as jest.Mock).mockResolvedValue({ created: false, from_bank: true, card: { meaning: "bakery" } });
    await render(<WordCard word={bakery} onClose={jest.fn()} testID="street-word" />);
    await fireEvent.press(screen.getByText("Save to cards"));
    expect(await screen.findByText("Already in your cards")).toBeTruthy();
  });

  test("a failed save shows the error and can be tried again", async () => {
    (addWord as jest.Mock).mockRejectedValueOnce(new Error("This word is not in the language you are learning."));
    await render(<WordCard word={bakery} onClose={jest.fn()} testID="street-word" />);
    await fireEvent.press(screen.getByText("Save to cards"));
    expect(await screen.findByText("This word is not in the language you are learning.")).toBeTruthy();
    expect(screen.getByText("Save to cards")).toBeTruthy();
  });

  test("tapping the word closes the card", async () => {
    const onClose = jest.fn();
    await render(<WordCard word={bakery} onClose={onClose} testID="street-word" />);
    await fireEvent.press(screen.getByLabelText("パン屋, bakery. Tap to close."));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("16 Dec: romaji on 3D words", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_FR_UI_01_a_japanese_word_shows_romaji_when_the_switch_is_on_and_can_flip_it", async () => {
    mockProfile = { target_language: "ja", show_furigana: true, romanization: { ja: true } };
    await render(<WordCard word={bakery} onClose={jest.fn()} testID="street-word" />);
    expect(screen.getByText("panya")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("word-romaji"));
    expect(mockUpdate).toHaveBeenCalledWith({ romanization: { ja: false } });
  });

  test("test_FR_UI_01_romaji_stays_hidden_when_the_switch_is_off", async () => {
    mockProfile = { target_language: "ja", show_furigana: true, romanization: { ja: false } };
    await render(<WordCard word={bakery} onClose={jest.fn()} testID="street-word" />);
    expect(screen.queryByText("panya")).toBeNull();
    expect(screen.getByTestId("word-romaji")).toBeTruthy();
  });
});
