/** Longest believable answer time; beyond it the time is "unknown" (the server agrees). */
export const MAX_ANSWER_MS = 10 * 60 * 1000;

/**
 * Time from showing a card to rating it, or null when it is not a real answer time
 * (the card sat on screen while the learner was elsewhere). Never blocks a rating (FR-FSRS-02).
 */
export function answerDuration(ms: number | null | undefined): number | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0 || ms > MAX_ANSWER_MS) {
    return null;
  }
  return Math.round(ms);
}
