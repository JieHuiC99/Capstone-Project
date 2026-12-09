import { LEVELS_BY_LANGUAGE, levelOptions, LOCKED_LEVELS, SHORT_LEVEL, type LanguageCode } from "../profile";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

const LANGS: LanguageCode[] = ["ja", "ko", "zh", "en"];

describe("FR-LANG-06 exam levels", () => {
  test("test_FR_LANG_06_each_course_lists_its_two_levels_then_the_higher_ones_locked", () => {
    for (const lang of LANGS) {
      const options = levelOptions(lang);
      const open = options.filter((o) => !o.locked).map((o) => o.value);
      expect(open).toEqual(LEVELS_BY_LANGUAGE[lang].map((l) => l.value));
      const locked = options.filter((o) => o.locked);
      expect(locked.length).toBe(LOCKED_LEVELS[lang].length);
      expect(locked.every((o) => o.reason && o.detail === o.reason)).toBe(true);
    }
    expect(levelOptions("ja").map((o) => o.label)).toEqual(["JLPT N5", "JLPT N4", "JLPT N3", "JLPT N2", "JLPT N1"]);
    expect(levelOptions("ja")[2].reason).toBe("Finish N5 and N4 first");
  });

  test("test_FR_LANG_06_no_locked_code_clashes_with_a_taught_level", () => {
    const taught = new Set(Object.keys(SHORT_LEVEL));
    for (const lang of LANGS) for (const l of LOCKED_LEVELS[lang]) expect(taught.has(l.value)).toBe(false);
  });
});
