import { apiFetch } from "./api";

export type Rating = 1 | 2 | 3 | 4;

export type ReviewCard = {
  id: number;
  expression: string;
  reading: string;
  meaning: string;
  level: string;
  kind?: "vocab" | "kanji" | "grammar" | "kana";
  /** FR-CONT-02: present for kana cards. */
  kana?: {
    script: "hiragana" | "katakana";
    romaji: string;
    row: string;
    group: "basic" | "dakuten" | "yoon";
    example: { word: string; meaning: string } | null;
  } | null;
  state: 1 | 2 | 3; // Learning, Review, Relearning (py-fsrs State)
  due: string;
  last_review: string | null;
};

export type DueQueue = {
  due_count: number;
  new_per_day: number;
  desired_retention: number;
  next_due: string | null; // earliest future due time (FR-FSRS-04)
  cards: ReviewCard[];
};

export const RATINGS: { value: Rating; label: string }[] = [
  { value: 1, label: "Again" },
  { value: 2, label: "Hard" },
  { value: 3, label: "Good" },
  { value: 4, label: "Easy" },
];

/** FR-FSRS-01: cards due now (also introduces today's new cards). */
export const getDueQueue = () => apiFetch<DueQueue>("/api/reviews/due/");

/** Longest believable answer time; beyond it the time is "unknown" (the server agrees). */
export const MAX_ANSWER_MS = 10 * 60 * 1000;

/**
 * Time from showing a card to rating it, or null when it is not a real answer time
 * (the card sat on screen while the learner was elsewhere). Never blocks a rating.
 */
export function answerDuration(ms: number | null | undefined): number | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0 || ms > MAX_ANSWER_MS) {
    return null;
  }
  return Math.round(ms);
}

/** FR-FSRS-02: rate a card; the server schedules it with FSRS. */
export const submitReview = (
  cardId: number,
  rating: Rating,
  durationMs: number | null,
  offline?: { clientReviewId: string; reviewedAt: string },
) =>
  apiFetch<{ card: ReviewCard; next_due: string }>("/api/reviews/", {
    method: "POST",
    body: JSON.stringify({
      card_id: cardId,
      rating,
      duration_ms: answerDuration(durationMs),
      // FR-FSRS-05: idempotent resend of ratings made offline.
      client_review_id: offline?.clientReviewId,
      reviewed_at: offline?.reviewedAt,
    }),
  });

/** A short human description of when a card is next due, e.g. "in 10 min". */
export function describeNextDue(nextDue: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((new Date(nextDue).getTime() - now) / 60_000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}
