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

/** "Hello" in each language, for the Home greeting. */
/** The language's name in itself, for the Home switcher (FR-LANG-05). */
export const NATIVE_NAME: Record<LanguageCode, string> = { ja: "日本語", ko: "한국어", zh: "中文", en: "English" };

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
