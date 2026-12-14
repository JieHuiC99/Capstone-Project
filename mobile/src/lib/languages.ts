import { apiFetch } from "./api";
import type { LanguageCode, Profile } from "./profile";

/** A language the app can teach (GET /api/languages/, ADR-011). */
export type LanguageInfo = {
  code: LanguageCode;
  name: string;
  native: string;
  framework: string;
  levels: { code: string; label: string }[];
  tts_locale: string;
  alphabet_lessons: boolean;
  available: boolean;
};

export const getLanguages = () =>
  apiFetch<{ languages: LanguageInfo[] }>("/api/languages/").then((r) => r.languages);

/** The language's name in itself, for the Home switcher (FR-LANG-05). */
export const NATIVE_NAME: Record<LanguageCode, string> = { ja: "日本語", ko: "한국어", zh: "中文", en: "English" };

/** "Hello" in each language, for the Home greeting. */
export const GREETING: Record<LanguageCode, string> = {
  ja: "こんにちは",
  ko: "안녕하세요",
  zh: "你好",
  en: "Hello",
};

/** A short sample used when the learner changes the speaking speed. */
export const SPEED_SAMPLE: Record<LanguageCode, string> = {
  ja: "こんにちは。よろしくお願いします。",
  ko: "안녕하세요. 만나서 반가워요.",
  zh: "你好。很高兴认识你。",
  en: "Hello. Nice to meet you.",
};

/** The exam each course prepares for, for explanations such as the readiness note. */
export const EXAM_NAME: Record<LanguageCode, string> = {
  ja: "the JLPT",
  ko: "TOPIK",
  zh: "the HSK",
  en: "a CEFR-based English exam",
};

/** The writing system to answer in, for "write what you heard". */
export const WRITE_IN: Record<LanguageCode, string> = {
  ja: "in kana or kanji",
  ko: "in Hangul",
  zh: "in Chinese characters",
  en: "in English",
};

/** Placeholder for the listening answer box, in the language being learnt. */
export const LISTEN_PLACEHOLDER: Record<LanguageCode, string> = {
  ja: "聞いた文を書いてください",
  ko: "들은 문장을 써 주세요",
  zh: "请写下你听到的句子",
  en: "Write what you heard",
};

/** Placeholder for a free-text test answer, in the language being learnt. */
export const ANSWER_PLACEHOLDER: Record<LanguageCode, string> = {
  ja: "日本語で書いてください",
  ko: "한국어로 써 주세요",
  zh: "请用中文写",
  en: "Write in English",
};

/** A sample word list for tutors (English is glossed in Malay). */
export const WORD_LIST_EXAMPLE: Record<LanguageCode, string> = {
  ja: "犬 - dog\n猫 - cat",
  ko: "개 - dog\n고양이 - cat",
  zh: "狗 - dog\n猫 - cat",
  en: "dog - anjing\ncat - kucing",
};

/** Names for the alphabet lessons of each course (kana, Hangul, pinyin). */
export const ALPHABET: Record<
  LanguageCode,
  { name: string; title: string; lesson: string; wow: string; glyph: string; pitch: string }
> = {
  ja: {
    name: "kana",
    title: "Hiragana & katakana",
    lesson: "Kana lesson",
    wow: "すごい!",
    glyph: "あ",
    pitch: "Guided lessons for hiragana and katakana, one row at a time.",
  },
  ko: {
    name: "Hangul letters",
    title: "Hangul",
    lesson: "Hangul lesson",
    wow: "대박!",
    glyph: "가",
    pitch: "Guided lessons for the Korean letters and how they join into syllable blocks.",
  },
  zh: {
    name: "pinyin sounds",
    title: "Pinyin",
    lesson: "Pinyin lesson",
    wow: "太棒了!",
    glyph: "ā",
    pitch: "Guided lessons for the sounds of Mandarin and its four tones.",
  },
  en: { name: "letters", title: "Alphabet", lesson: "Lesson", wow: "Amazing!", glyph: "A", pitch: "" },
};

/**
 * What a beginner needs to know about each course's writing, in plain words (16 Dec feedback: a
 * friend did not know what hiragana or katakana were). The "reading" is the same aid the app
 * calls romaji, romanization or pinyin: the language written in English letters.
 */
export const SCRIPT_GUIDE: Record<LanguageCode, { writing: string; reading: string; alphabet: string } | null> = {
  ja: {
    writing: "Hiragana and katakana are Japanese's two sound alphabets (each symbol is a sound, like あ = a). Kanji are Chinese-style characters for whole words.",
    reading: "Romaji writes Japanese in English letters (e.g. arigatou) so you can read it before you learn the symbols.",
    alphabet: "Hiragana & katakana: the two Japanese alphabets",
  },
  ko: {
    writing: "Hangul is Korean's alphabet: each letter is a sound, and letters join into syllable blocks (한 = han).",
    reading: "Romanization writes Korean in English letters (e.g. annyeong) so you can read it before you learn Hangul.",
    alphabet: "Hangul: the Korean alphabet",
  },
  zh: {
    writing: "Chinese is written in characters (汉字), each one a word or part of a word.",
    reading: "Pinyin writes the sounds in English letters with tone marks (e.g. nǐ hǎo) so you can read and say it before you know the characters.",
    alphabet: "Pinyin: Chinese sounds in English letters",
  },
  en: null,
};

/**
 * Reading aids per course (FR-UI-01), each saved separately (5 Dec feedback):
 * - Japanese: furigana over kanji (`show_furigana`) and a romaji line under replies;
 * - Chinese: pinyin over characters;
 * - Korean: a romaja (Revised Romanization) line under replies;
 * - English: none.
 */
export const ROMANIZATION: Record<LanguageCode, { label: string; body: string } | null> = {
  ja: { label: "Show romaji", body: "Japanese in Latin letters under Lotl's replies." },
  ko: { label: "Show romanization", body: "Korean in Latin letters (romaja) under Lotl's replies." },
  zh: { label: "Show pinyin", body: "Pinyin above the characters in conversations and practice." },
  en: null,
};

/** Whether readings go over the words: furigana (Japanese) or pinyin (Chinese). */
export function showReadings(profile: Pick<Profile, "target_language" | "show_furigana" | "romanization"> | null | undefined): boolean {
  if (!profile) return true;
  if (profile.target_language === "ja") return profile.show_furigana;
  if (profile.target_language === "zh") return profile.romanization?.zh ?? profile.show_furigana;
  return false;
}

/** Whether a romaji / romaja line is shown under replies (Japanese and Korean). */
export function showRomanLine(profile: Pick<Profile, "target_language" | "romanization"> | null | undefined): boolean {
  const code = profile?.target_language;
  return (code === "ja" || code === "ko") && Boolean(profile?.romanization?.[code]);
}
