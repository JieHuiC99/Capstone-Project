import { apiFetch } from "./api";

export type Level = "N5" | "N4";

/** The learner profile as returned by GET /api/me/ (FR-AUTH-02). */
export type Profile = {
  user_id: string;
  email: string | null;
  display_name: string;
  target_cert: "JLPT";
  level: Level | ""; // "" until onboarding is completed (FR-AUTH-03)
  desired_retention: number;
  show_furigana: boolean; // FR-UI-01
  reminder_enabled: boolean; // FR-FSRS-04
  reminder_time: string | null; // "HH:MM:SS", device local time
  study_kana: boolean; // FR-CONT-02: learn hiragana/katakana first
  consent_version: number | null; // NFR-PRIV-01: study consent agreed in the app
  consented_at: string | null;
  retention_study: boolean; // optional consent item 7
  consent_required: boolean; // true until the current consent version is agreed
  created_at: string;
  updated_at: string;
};

export type ProfileChanges = Partial<{
  display_name: string;
  level: Level;
  desired_retention: number;
  show_furigana: boolean;
  reminder_enabled: boolean;
  reminder_time: string | null;
  study_kana: boolean;
}>;

export const LEVELS: { value: Level; label: string; description: string }[] = [
  { value: "N5", label: "JLPT N5", description: "Beginner: basic phrases, hiragana, katakana" },
  { value: "N4", label: "JLPT N4", description: "Elementary: everyday conversation and basic kanji" },
];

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
