import { chatPlaceholder, replyPlaceholder, spaceAfter } from "../partner-text";

// Spacing as the backend tokenisers send it (core/languages/ko.py, en.py, zh.py; dialogue/words.py).
const ko = [
  { surface: "어서오세요", space: true },
  { surface: "몇", space: true },
  { surface: "분이세요", space: false },
];
const ja = [
  { surface: "いらっしゃいませ", space: false },
  { surface: "。", space: false },
];

const join = (tokens: { surface: string; space?: boolean }[]) =>
  tokens.map((t, i) => t.surface + (spaceAfter(tokens, i) ? " " : "")).join("");

describe("roleplay partner text and reply box per language", () => {
  test("test_FR_CHAT_03_korean_words_keep_their_spaces", () => {
    expect(join(ko)).toBe("어서오세요 몇 분이세요");
  });

  test("test_FR_CHAT_03_english_words_keep_their_spaces", () => {
    const en = [
      { surface: "Welcome", space: false },
      { surface: "!", space: true },
      { surface: "Table", space: true },
      { surface: "for", space: true },
      { surface: "two", space: false },
      { surface: "?", space: false },
    ];
    expect(join(en)).toBe("Welcome! Table for two?");
  });

  test("test_FR_CHAT_03_japanese_and_chinese_stay_unspaced", () => {
    expect(join(ja)).toBe("いらっしゃいませ。");
    expect(join([{ surface: "欢迎", space: false }, { surface: "光临", space: false }])).toBe("欢迎光临");
  });

  test("test_FR_CHAT_03_no_trailing_space_and_missing_flag_means_none", () => {
    expect(spaceAfter([{ space: true }], 0)).toBe(false);
    expect(spaceAfter([{}, {}], 0)).toBe(false);
  });

  test.each([
    ["ja", "日本語で書いてください"],
    ["ko", "한국어로 써 주세요"],
    ["zh", "请用中文写"],
    ["en", "Write in English"],
  ] as const)("test_reply_placeholder_%s", (language, expected) => {
    expect(replyPlaceholder(language)).toBe(expected);
  });

  test("test_reply_placeholder_defaults_to_japanese_before_the_profile_loads", () => {
    expect(replyPlaceholder(undefined)).toBe("日本語で書いてください");
    expect(chatPlaceholder(undefined)).toContain("日本語");
  });

  test("test_chat_placeholder_matches_the_target_language", () => {
    expect(chatPlaceholder("ko")).toContain("한국어");
    expect(chatPlaceholder("zh")).toContain("中文");
    expect(chatPlaceholder("en")).toContain("English");
  });
});
