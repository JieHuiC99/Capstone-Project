// 16 Dec: romaji for a kana reading, in the app, so 3D words and AR tags can show it without a
// server call. Same Hepburn spelling as backend/core/romanize.py (long vowels written out).
const KANA: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゔ: "vu",
};
const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };
const SMALL_VOWEL: Record<string, string> = { ぁ: "a", ぃ: "i", ぇ: "e", ぉ: "o" };
const PUNCT: Record<string, string> = { "。": ".", "、": ",", "！": "!", "？": "?", "・": " ", "　": " " };

const toHiragana = (text: string) =>
  Array.from(text, (c) => (c >= "ァ" && c <= "ヶ" ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c)).join("");

/** Hepburn romaji of a kana string; anything that is not kana (e.g. kanji) is left as it is. */
export function kanaToRomaji(kana: string): string {
  const text = toHiragana(kana);
  let out = "";
  let double = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1] ?? "";
    if (c === "っ") {
      double = true;
      continue;
    }
    if (c === "ー") {
      out += /[aeiou]/.exec([...out].reverse().join(""))?.[0] ?? "";
      continue;
    }
    if (PUNCT[c] !== undefined) {
      out += PUNCT[c];
      continue;
    }
    let syllable = KANA[c];
    if (syllable === undefined) {
      out += c;
      double = false;
      continue;
    }
    if (SMALL_Y[next] !== undefined && syllable.endsWith("i")) {
      // きゃ -> kya, しゃ -> sha, ちゃ -> cha, じゃ -> ja
      const base = syllable.slice(0, -1);
      syllable = ["sh", "ch", "j"].includes(base) ? base + SMALL_Y[next] : base + "y" + SMALL_Y[next];
      i++;
    } else if (SMALL_VOWEL[next] !== undefined && syllable.length > 1) {
      syllable = syllable.slice(0, -1) + SMALL_VOWEL[next];
      i++;
    }
    if (double) {
      syllable = (syllable.startsWith("ch") ? "t" : syllable[0]) + syllable;
      double = false;
    }
    out += syllable;
  }
  return out;
}

/** Romaji for a Japanese word: from its kana reading, or the word itself when it is already kana. */
export function romajiOf(expression: string, reading?: string): string {
  const source = reading && reading !== expression ? reading : expression;
  const romaji = kanaToRomaji(source);
  return /[぀-ヿ]/.test(source) && !/[㐀-鿿]/.test(romaji) ? romaji : "";
}
