import * as Speech from "expo-speech";

import { chooseJapaneseVoice, resetVoiceCache, speakJapanese } from "../speech";

jest.mock("expo-speech", () => ({
  speak: jest.fn(),
  stop: jest.fn(() => Promise.resolve()),
  getAvailableVoicesAsync: jest.fn(),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));

const voices = Speech.getAvailableVoicesAsync as jest.Mock;
const speak = Speech.speak as jest.Mock;

const EN = { identifier: "en-us-x-sfg-local", language: "en-US", quality: "Default" };
const JA_NET = { identifier: "ja-jp-x-htm-network", language: "ja-JP", quality: "Enhanced" };
const JA_LOCAL = { identifier: "ja-jp-x-jab-local", language: "ja-JP", quality: "Default" };

describe("FR-VOICE-02 Japanese voice selection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetVoiceCache();
  });

  test("test_FR_VOICE_02_local_japanese_voice_is_preferred", () => {
    expect(chooseJapaneseVoice([EN, JA_NET, JA_LOCAL])?.identifier).toBe(JA_LOCAL.identifier);
    expect(chooseJapaneseVoice([EN, JA_NET])?.identifier).toBe(JA_NET.identifier);
    expect(chooseJapaneseVoice([{ identifier: "x", language: "ja_JP" }])?.identifier).toBe("x");
  });

  test("test_FR_VOICE_02_no_japanese_voice_means_none", () => {
    expect(chooseJapaneseVoice([EN])).toBeNull();
  });

  test("test_FR_VOICE_02_speaks_with_the_japanese_voice", async () => {
    voices.mockResolvedValue([EN, JA_LOCAL]);
    expect(await speakJapanese("あ")).toBe(true);
    expect(speak).toHaveBeenCalledWith(
      "あ",
      expect.objectContaining({ language: "ja-JP", voice: JA_LOCAL.identifier }),
    );
  });

  test("test_FR_VOICE_02_never_falls_back_to_english", async () => {
    voices.mockResolvedValue([EN]);
    const done = jest.fn();
    expect(await speakJapanese("あ", done)).toBe(false);
    expect(speak).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalled();
  });
});
