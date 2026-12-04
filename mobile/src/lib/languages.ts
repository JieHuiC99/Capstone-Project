import { apiFetch } from "./api";
import type { LanguageCode } from "./profile";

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
 * The reading aid the "show readings" switch controls: furigana over kanji (Japanese) and
 * pinyin over characters (Chinese). Hangul and English have none, so the switch is hidden.
 */
export const READING_AID: Record<LanguageCode, { label: string; body: string } | null> = {
  ja: { label: "Show furigana", body: "Readings above kanji in conversations and practice." },
  zh: { label: "Show pinyin", body: "Pinyin above characters in conversations and practice." },
  ko: null,
  en: null,
};
