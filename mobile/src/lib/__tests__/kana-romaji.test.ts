import { kanaToRomaji, romajiOf } from "../kana-romaji";

test("test_FR_UI_01_kana_become_hepburn_romaji", () => {
  expect(kanaToRomaji("えき")).toBe("eki");
  expect(kanaToRomaji("ぱんや")).toBe("panya");
  expect(kanaToRomaji("パンや")).toBe("panya");
  expect(kanaToRomaji("きっさてん")).toBe("kissaten");
  expect(kanaToRomaji("コーヒー")).toBe("koohii");
  expect(kanaToRomaji("しゃしん")).toBe("shashin");
  expect(kanaToRomaji("ちょうちん")).toBe("chouchin");
  expect(kanaToRomaji("じてんしゃ")).toBe("jitensha");
  expect(kanaToRomaji("まっちゃ")).toBe("matcha");
});

test("test_FR_UI_01_romaji_of_a_word_uses_its_reading_and_skips_kanji_only", () => {
  expect(romajiOf("駅", "えき")).toBe("eki");
  expect(romajiOf("りんご", "りんご")).toBe("ringo");
  expect(romajiOf("駅", "")).toBe(""); // no kana to read
});
