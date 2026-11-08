import { apiFetch } from "./api";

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

/** FR-DASH-01/02: progress figures computed on the server from the source tables. */
export const getStats = (days = 30) => apiFetch<Stats>(`/api/stats/?days=${days}`);
