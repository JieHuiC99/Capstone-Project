import { apiFetch } from "./api";
import type { Badge } from "./badges";
import { EXAM_NAME } from "./languages";
import type { LanguageCode } from "./profile";

export type Retention = {
  n: number;
  recalled: number;
  rate: number | null;
  ci95: [number, number] | null;
  predicted_recall: number | null;
};

export type Stats = {
  generated_at: string;
  days: number;
  time_zone: string;
  /** FR-UI-02: consecutive local days with at least one review. */
  streak: number;
  /** FR-UI-02: activity since local midnight, against the daily goal. */
  today: {
    reviews: number;
    conversation_turns: number;
    practice_attempts: number;
    goal: { reviews: number; speaking_or_chat: number };
    goal_met: boolean;
  };
  /** FR-UI-05: milestones, computed on the server. */
  badges: Badge[];
  reviews_per_day: { date: string; count: number; again: number }[];
  retention: Retention;
  retention_recent: Retention;
  desired_retention: number;
  cards: { total: number; due_now: number; learning: number; review: number; relearning: number };
  coverage: { level: string; items: number; in_review: number; rate: number | null };
  voice_practice: { n: number; mean_score: number | null };
  mock_tests: { id: number; date: string; level: string; score: number; max_score: number }[];
  readiness: {
    value: number | null;
    components: { coverage: number | null; retention: number | null; mock: number | null };
    weights: Record<string, number>;
    formula: string;
  };
};

/** Reviews of Review-stage cards needed before recall is shown (backend MIN_RETENTION_N). */
export const MIN_RECALL_REVIEWS = 10;

/** FR-DASH-01/02: progress figures computed on the server from the source tables. */
export const getStats = (days = 30) =>
  apiFetch<Stats>(`/api/stats/?days=${days}&tz=${encodeURIComponent(deviceTimeZone())}`);

/** The phone's IANA time zone, so "today" and the streak follow the learner's day. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** 0..1 progress towards today's goal: reviews and one spoken/chat activity, equally weighted. */
export function goalProgress(today: Stats["today"]): number {
  const reviews = Math.min(1, today.reviews / Math.max(1, today.goal.reviews));
  const talk = Math.min(1, (today.conversation_turns + today.practice_attempts) / today.goal.speaking_or_chat);
  return (reviews + talk) / 2;
}

/** Pure helper (tested): the four Home figures, "–" only while the stats are not loaded. */
export function homeFigures(stats: Stats | null, dueCount: number | null) {
  if (!stats) return { streak: "–", words: "–", due: dueCount == null ? "–" : String(dueCount), ready: "–" };
  return {
    streak: String(stats.streak),
    words: `${stats.coverage.in_review}/${stats.coverage.items}`,
    due: String(dueCount ?? stats.cards.due_now),
    ready: stats.readiness.value == null ? "–" : `${stats.readiness.value}%`,
  };
}

/** The Ready tooltip: what the estimate is made of, with the server's own weights. */
export function readinessHelp(language: LanguageCode, level: string, stats: Stats | null): string {
  const w = stats?.readiness.weights ?? { coverage: 0.4, retention: 0.3, mock: 0.3 };
  const pct = (k: string) => `${Math.round((w[k] ?? 0) * 100)}%`;
  return (
    `Exam readiness estimates how prepared you are for ${EXAM_NAME[language]}${level ? ` (${level})` : ""}, ` +
    `from 0 to 100%: words learned (${pct("coverage")}), recall on reviewed cards (${pct("retention")}, ` +
    `once you have 10 reviews) and your latest mock test (${pct("mock")}). Parts you have not done yet ` +
    "are left out. It is an estimate, not a pass prediction."
  );
}
