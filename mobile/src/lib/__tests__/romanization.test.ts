jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import { showReadings, showRomanLine } from "../languages";
import { romanizedLine } from "../partner-text";

const profile = (target_language: "ja" | "ko" | "zh" | "en", over = {}) => ({
  target_language,
  show_furigana: true,
  romanization: {},
  ...over,
});

describe("FR-UI-01 romaji, romaja and pinyin per course", () => {
  test("test_FR_UI_01_romaji_line_reads_naturally", () => {
    const tokens = [
      { surface: "今日", romanized: "kyou" },
      { surface: "は", romanized: "wa" },
      { surface: "何", romanized: "nani" },
      { surface: "を", romanized: "o" },
      { surface: "しました", romanized: "shimashita" },
      { surface: "か", romanized: "ka" },
      { surface: "。", romanized: "." },
    ];
    expect(romanizedLine(tokens)).toBe("Kyou wa nani o shimashita ka.");
  });

  test("test_FR_UI_01_no_romanization_means_no_line", () => {
    expect(romanizedLine([{ surface: "你好" }])).toBe("");
    expect(romanizedLine(undefined)).toBe("");
  });

  test("test_FR_UI_01_each_course_keeps_its_own_switch", () => {
    expect(showRomanLine(profile("ko", { romanization: { ko: true } }))).toBe(true);
    expect(showRomanLine(profile("ja", { romanization: { ko: true } }))).toBe(false);
    expect(showRomanLine(profile("zh", { romanization: { zh: true } }))).toBe(false); // pinyin goes above
    expect(showRomanLine(profile("en", { romanization: { ja: true } }))).toBe(false);
  });

  test("test_FR_UI_01_pinyin_follows_the_chinese_switch_not_furigana", () => {
    expect(showReadings(profile("zh", { romanization: { zh: false } }))).toBe(false);
    expect(showReadings(profile("zh"))).toBe(true); // default: as furigana was
    expect(showReadings(profile("ja", { show_furigana: false, romanization: { zh: true } }))).toBe(false);
    expect(showReadings(profile("ko"))).toBe(false);
  });
});
