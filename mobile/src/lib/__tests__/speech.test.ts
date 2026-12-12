import * as Speech from "expo-speech";

import {
  chooseJapaneseVoice,
  chooseVoice,
  onVoiceMissing,
  resetVoiceCache,
  setLearningLanguage,
  speakJapanese,
  speakLearning,
} from "../speech";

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

describe("FR-LANG-01 voices per language", () => {
  const KO = { identifier: "ko-kr-x-ism-local", language: "ko-KR" };
  const ZH_TW = { identifier: "zh-tw-x-ctd-local", language: "zh-TW" };
  const ZH_CN = { identifier: "cmn-cn-x-ccc-local", language: "zh-CN" };

  beforeEach(() => {
    jest.clearAllMocks();
    resetVoiceCache();
  });

  test("test_FR_LANG_01_mainland_mandarin_preferred_for_zh_CN", () => {
    expect(chooseVoice([EN, ZH_TW, ZH_CN], "zh-CN")?.identifier).toBe(ZH_CN.identifier);
    expect(chooseVoice([EN, ZH_TW], "zh-CN")?.identifier).toBe(ZH_TW.identifier);
  });

  test("test_FR_LANG_01_learning_language_picks_its_own_voice", async () => {
    voices.mockResolvedValue([EN, JA_LOCAL, KO]);
    setLearningLanguage("ko");
    expect(await speakLearning("안녕하세요")).toBe(true);
    expect(speak).toHaveBeenCalledWith("안녕하세요", expect.objectContaining({ language: "ko-KR", voice: KO.identifier }));
    setLearningLanguage("ja");
  });

  test("test_FR_LANG_01_no_voice_for_the_language_means_silence", async () => {
    voices.mockResolvedValue([EN, JA_LOCAL]);
    setLearningLanguage("zh");
    expect(await speakLearning("你好")).toBe(false);
    expect(speak).not.toHaveBeenCalled();
    setLearningLanguage("ja");
  });
});

describe("FR-VOICE-02 Listen is never silent without a reason", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetVoiceCache();
  });
  afterEach(() => jest.useRealTimers());

  test("test_FR_VOICE_02_hanging_voice_list_does_not_block_speech", async () => {
    jest.useFakeTimers();
    voices.mockReturnValue(new Promise(() => undefined)); // browser never fires voiceschanged
    const spoken = speakLearning("こんにちは");
    await jest.advanceTimersByTimeAsync(2000);
    expect(await spoken).toBe(true);
    expect(speak).toHaveBeenCalledWith("こんにちは", expect.objectContaining({ language: "ja-JP" }));
    expect(speak.mock.calls[0][1].voice).toBeUndefined();
  });

  test("test_FR_VOICE_02_voice_list_is_asked_again_after_a_timeout", async () => {
    jest.useFakeTimers();
    voices.mockReturnValueOnce(new Promise(() => undefined));
    const first = speakLearning("あ");
    await jest.advanceTimersByTimeAsync(2000);
    await first;
    voices.mockResolvedValue([JA_LOCAL]);
    expect(await speakLearning("い")).toBe(true);
    expect(speak).toHaveBeenLastCalledWith("い", expect.objectContaining({ voice: JA_LOCAL.identifier }));
  });

  test("test_FR_VOICE_02_missing_voice_is_reported_to_the_app", async () => {
    voices.mockResolvedValue([EN]);
    const heard = jest.fn();
    const stop = onVoiceMissing(heard);
    setLearningLanguage("ko");
    expect(await speakLearning("안녕")).toBe(false);
    expect(heard).toHaveBeenCalledWith("ko-KR");
    stop();
    setLearningLanguage("ja");
  });
});

describe("a friendlier voice (13 Dec)", () => {
  test("natural browser voices come first, then Google's, then installed ones", () => {
    const installed = { identifier: "ayumi", language: "ja-JP", name: "Microsoft Ayumi - Japanese (Japan)" };
    const google = { identifier: "google", language: "ja-JP", name: "Google 日本語" };
    const natural = { identifier: "nanami", language: "ja-JP", name: "Microsoft Nanami Online (Natural) - Japanese (Japan)" };
    expect(chooseVoice([installed, google, natural], "ja-JP")?.identifier).toBe("nanami");
    expect(chooseVoice([installed, google], "ja-JP")?.identifier).toBe("google");
    expect(chooseVoice([installed], "ja-JP")?.identifier).toBe("ayumi");
  });
});
