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
  created_at: string;
  updated_at: string;
};

export type ProfileChanges = Partial<{
  display_name: string;
  level: Level;
  desired_retention: number;
}>;

export const LEVELS: { value: Level; label: string; description: string }[] = [
  { value: "N5", label: "JLPT N5", description: "Beginner: basic phrases, hiragana, katakana" },
  { value: "N4", label: "JLPT N4", description: "Elementary: everyday conversation and basic kanji" },
];

export const getMyProfile = () => apiFetch<Profile>("/api/me/");

export const updateMyProfile = (changes: ProfileChanges) =>
  apiFetch<Profile>("/api/me/", { method: "PATCH", body: JSON.stringify(changes) });
