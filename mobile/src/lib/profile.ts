import { apiFetch } from "./api";

export type LanguageCode = "ja" | "ko" | "zh" | "en";
export type Level = "N5" | "N4" | "K1" | "K2" | "H1" | "H2" | "A1" | "A2";

/** The learner profile as returned by GET /api/me/ (FR-AUTH-02). */
export type Profile = {
  user_id: string;
  email: string | null;
  display_name: string;
  target_cert: "JLPT";
  /** The language being learnt (ADR-011). */
  target_language: LanguageCode;
  level: Level | ""; // "" until onboarding is completed (FR-AUTH-03)
  /** FR-LANG-05: every language this learner studies, in the order they were added. */
  studied_languages: LanguageCode[];
  desired_retention: number;
  show_furigana: boolean; // FR-UI-01
  /** FR-CHAT-11: subtitles (a translation) under Lotl's lines in Talk. */
  show_translation?: boolean;
  /** FR-UI-01 per course: romaji (ja) / romaja (ko) line, pinyin over characters (zh). */
  romanization?: Romanization;
  reminder_enabled: boolean; // FR-FSRS-04
  reminder_time: string | null; // "HH:MM:SS", device local time
  study_kana: boolean; // FR-CONT-02: learn hiragana/katakana first
  mistakes_to_reviews: boolean; // FR-FSRS-06
  role: "learner" | "tutor"; // FR-TUTOR-01
  consent_version: number | null; // NFR-PRIV-01: study consent agreed in the app
  consented_at: string | null;
  retention_study: boolean; // optional consent item 7
  consent_required: boolean; // true until the current consent version is agreed
  created_at: string;
  updated_at: string;
};

export type Romanization = Partial<Record<"ja" | "ko" | "zh", boolean>>;

export type ProfileChanges = Partial<{
  display_name: string;
  level: Level;
  target_language: LanguageCode;
  desired_retention: number;
  show_furigana: boolean;
  show_translation: boolean;
  romanization: Romanization;
  reminder_enabled: boolean;
  reminder_time: string | null;
  study_kana: boolean;
  mistakes_to_reviews: boolean;
  role: "learner" | "tutor";
}>;

/** Levels per language, following each language's own certification (ADR-011). */
/** "TOPIK I · level 1" for K1: the level in its own exam's words (FR-LANG-05). */
export function levelLabel(level: Level | ""): string {
  for (const levels of Object.values(LEVELS_BY_LANGUAGE)) {
    const found = levels.find((l) => l.value === level);
    if (found) return found.label;
  }
  return "";
}

export const LEVELS_BY_LANGUAGE: Record<LanguageCode, { value: Level; label: string; description: string }[]> = {
  ja: [
    { value: "N5", label: "JLPT N5", description: "Beginner: basic phrases, hiragana, katakana" },
    { value: "N4", label: "JLPT N4", description: "Elementary: everyday conversation and basic kanji" },
  ],
  ko: [
    { value: "K1", label: "TOPIK I · level 1", description: "Beginner: Hangul, greetings, basic sentences" },
    { value: "K2", label: "TOPIK I · level 2", description: "Elementary: daily life and simple conversations" },
  ],
  zh: [
    { value: "H1", label: "HSK 1", description: "Beginner: pinyin, tones and 150 basic words" },
    { value: "H2", label: "HSK 2", description: "Elementary: simple daily conversations" },
  ],
  en: [
    { value: "A1", label: "CEFR A1", description: "Beginner: everyday words and simple phrases" },
    { value: "A2", label: "CEFR A2", description: "Elementary: routine tasks and short exchanges" },
  ],
};

/** The two levels each course teaches, in a short form for the top bar ("N5", "TOPIK 1"). */
export const SHORT_LEVEL: Record<Level, string> = {
  N5: "N5",
  N4: "N4",
  K1: "TOPIK 1",
  K2: "TOPIK 2",
  H1: "HSK 1",
  H2: "HSK 2",
  A1: "A1",
  A2: "A2",
};

/**
 * FR-LANG-06: the higher levels of each exam, shown locked so learners see the path ahead. The
 * course teaches the first two; these open once both are finished (not built in this project).
 */
export const LOCKED_LEVELS: Record<LanguageCode, { value: string; label: string }[]> = {
  ja: [
    { value: "N3", label: "JLPT N3" },
    { value: "N2", label: "JLPT N2" },
    { value: "N1", label: "JLPT N1" },
  ],
  ko: [
    { value: "K3", label: "TOPIK II · level 3" },
    { value: "K4", label: "TOPIK II · level 4" },
    { value: "K5", label: "TOPIK II · level 5" },
    { value: "K6", label: "TOPIK II · level 6" },
  ],
  zh: [
    { value: "H3", label: "HSK 3" },
    { value: "H4", label: "HSK 4" },
    { value: "H5", label: "HSK 5" },
    { value: "H6", label: "HSK 6" },
  ],
  en: [
    { value: "B1", label: "CEFR B1" },
    { value: "B2", label: "CEFR B2" },
    { value: "C1", label: "CEFR C1" },
    { value: "C2", label: "CEFR C2" },
  ],
};

/** Why the higher levels are locked, in the course's own level names. */
export const LOCKED_REASON: Record<LanguageCode, string> = {
  ja: "Finish N5 and N4 first",
  ko: "Finish TOPIK I levels 1 and 2 first",
  zh: "Finish HSK 1 and HSK 2 first",
  en: "Finish A1 and A2 first",
};

export type LevelOption = { value: string; label: string; detail?: string; locked?: boolean; reason?: string };

/** Pure helper (tested): every level of the course's exam, the taught ones first, the rest locked. */
export function levelOptions(language: LanguageCode): LevelOption[] {
  const open = (LEVELS_BY_LANGUAGE[language] ?? []).map((l) => ({
    value: l.value as string,
    label: l.label,
    detail: l.description,
  }));
  const locked = (LOCKED_LEVELS[language] ?? []).map((l) => ({
    ...l,
    locked: true,
    reason: LOCKED_REASON[language],
    detail: LOCKED_REASON[language],
  }));
  return [...open, ...locked];
}

/** Japanese levels (kept for existing screens). */
export const LEVELS = LEVELS_BY_LANGUAGE.ja;

export const getMyProfile = () => apiFetch<Profile>("/api/me/");

/**
 * The consent screen's text (app/consent.tsx) is this version of docs/uat/consent-form.md. If the
 * text changes, bump this and the backend's STUDY_CONSENT_VERSION together, so everyone is asked again.
 */
export const CONSENT_VERSION = 1;

/** NFR-PRIV-01: record the learner's agreement to consent `version`. */
export const recordConsent = (version: number, retentionStudy: boolean) =>
  apiFetch<Profile>("/api/me/consent/", {
    method: "POST",
    body: JSON.stringify({ version, agree: true, retention_study: retentionStudy }),
  });

export const updateMyProfile = (changes: ProfileChanges) =>
  apiFetch<Profile>("/api/me/", { method: "PATCH", body: JSON.stringify(changes) });
