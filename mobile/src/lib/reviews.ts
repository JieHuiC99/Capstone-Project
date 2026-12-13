import { answerDuration } from "./answer-time";
import { apiFetch } from "./api";
import { deviceTimeZone } from "./stats";

export { answerDuration, MAX_ANSWER_MS } from "./answer-time";

export type Rating = 1 | 2 | 3 | 4;

export type ReviewCard = {
  /** FR-CONT-04: an example sentence from Tatoeba and its English, when one was found. */
  example?: string;
  example_en?: string;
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
  /** FR-FSRS-06: present for "Fix the sentence" cards made from the learner's own errors. */
  mistake?: {
    rule: string;
    category: string;
    span: string;
    fix: string;
    start: number;
    end: number;
    origin: string;
  } | null;
  state: 1 | 2 | 3; // Learning, Review, Relearning (py-fsrs State)
  due: string;
  last_review: string | null;
  /** FR-FSRS-08: when each rating would bring the card back (review queue only). */
  preview?: Record<"1" | "2" | "3" | "4", string> | null;
  tags?: string[];
  lapses?: number;
  suspended?: boolean;
  /** FR-FSRS-13: what the card asks; a word can have several cards. */
  template?: "recognition" | "reverse" | "listening" | "cloze";
  /** FR-READ-01: the sentence a mined word came from (cloze cards blank the word out). */
  sentence?: string;
};

export type DueQueue = {
  due_count: number;
  new_per_day: number;
  max_reviews_per_day?: number;
  desired_retention: number;
  next_due: string | null; // earliest future due time (FR-FSRS-04)
  cards: ReviewCard[];
};

/** `hint` is the plain-words meaning shown under each button (learners asked what they mean). */
export const RATINGS: { value: Rating; label: string; hint: string }[] = [
  { value: 1, label: "Again", hint: "Forgot it" },
  { value: 2, label: "Hard", hint: "Struggled" },
  { value: 3, label: "Good", hint: "Got it" },
  { value: 4, label: "Easy", hint: "Too easy" },
];

/** FR-FSRS-01: cards due now (also introduces today's new cards). */
export const getDueQueue = () =>
  apiFetch<DueQueue>(`/api/reviews/due/?tz=${encodeURIComponent(deviceTimeZone())}`);

/** FR-FSRS-02: rate a card; the server schedules it with FSRS. */
export const submitReview = (
  cardId: number,
  rating: Rating,
  durationMs: number | null,
  offline?: { clientReviewId: string; reviewedAt: string },
) =>
  apiFetch<{ card: ReviewCard; next_due: string; leech?: boolean }>("/api/reviews/", {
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

/** The learn-ahead limit: learning-step cards due within this window come back this session. */
export const LEARN_AHEAD_MS = 20 * 60_000;

/**
 * FR-FSRS-01/02 (standard spaced-repetition behaviour): after a rating, a card still in its learning steps (Again 1 min,
 * Hard 5 min, Good 10 min on a new card) is shown again later in the same session instead of the
 * session ending. It goes after the cards that are due before it; a card that has graduated to
 * Review (days away) is not re-queued.
 */
export function requeue(queue: ReviewCard[], index: number, updated: ReviewCard, now = Date.now()): ReviewCard[] {
  if (updated.state === 2 || !updated.due) return queue;
  const due = new Date(updated.due).getTime();
  if (Number.isNaN(due) || due - now > LEARN_AHEAD_MS) return queue;
  const later = queue.findIndex((c, i) => i > index && new Date(c.due).getTime() > due);
  const at = later === -1 ? queue.length : later;
  return [...queue.slice(0, at), updated, ...queue.slice(at)];
}

/** A short human description of when a card is next due, e.g. "in 10 min". */
export function describeNextDue(nextDue: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((new Date(nextDue).getTime() - now) / 60_000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

/**
 * FR-FSRS-08: the interval label under a rating button, compact style: "10m", "3h", "5d",
 * "2mo", "1.5y". Rounded the way a learner reads it, not exact.
 */
export function formatInterval(due: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((new Date(due).getTime() - now) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  const years = days / 365;
  return `${years < 10 ? Math.round(years * 10) / 10 : Math.round(years)}y`;
}
