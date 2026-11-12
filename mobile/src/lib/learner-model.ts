import { apiFetch } from "./api";
import { deviceTimeZone } from "./stats";

export type SkillName = "vocabulary" | "grammar" | "listening" | "speaking" | "alphabet";

/** FR-DASH-03: an explainable view of memory and skills, from the server. */
export type LearnerModel = {
  language: string;
  forecast: { date: string; due: number }[];
  expected_recall: number | null;
  studied_cards: number;
  at_risk: { card_id: number; expression: string; reading: string; recall: number }[];
  skills: Record<SkillName, { value: number | null; n: number }>;
};

export const getLearnerModel = () =>
  apiFetch<LearnerModel>(`/api/learner-model/?tz=${encodeURIComponent(deviceTimeZone())}`);
