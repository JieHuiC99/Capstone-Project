/**
 * The result summaries of Shadowing and Listening (Phase 6): how a score reads (a headline, a
 * colour) and how a run of rounds or sentences is summed up. Pure, so it is tested without a
 * screen. Scores are 0 to 100, as the server returns them.
 */
export type Tone = "great" | "good" | "low";

export const toneFor = (score: number): Tone => (score >= 80 ? "great" : score >= 50 ? "good" : "low");

export const HEADLINE: Record<Tone, string> = {
  great: "Excellent",
  good: "Nice work, keep going",
  low: "Keep practising, you will get there",
};

export const average = (scores: number[]): number =>
  scores.length ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;

export type ShadowSummary = {
  first: number;
  last: number;
  best: number;
  average: number;
  /** last minus first; null with fewer than two rounds. */
  improvement: number | null;
  title: string;
  line: string;
};

/** Three rounds of one sentence: did the learner get smoother? */
export function shadowSummary(scores: number[]): ShadowSummary | null {
  if (!scores.length) return null;
  const first = scores[0];
  const last = scores[scores.length - 1];
  const improvement = scores.length > 1 ? last - first : null;
  let title = HEADLINE[toneFor(last)];
  let line = `Your last round scored ${last}.`;
  if (improvement !== null && improvement >= 5) {
    title = "You got smoother";
    line = `Round ${scores.length} beat round 1 by ${improvement} points (${first} → ${last}).`;
  } else if (improvement !== null && improvement >= 0) {
    line = `You held your level across ${scores.length} rounds (${first} → ${last}).`;
  } else if (improvement !== null) {
    line = `The last round was ${-improvement} points lower than the first (${first} → ${last}). Try the sentence once more.`;
  }
  return { first, last, best: Math.max(...scores), average: average(scores), improvement, title, line };
}

/** "This session: 3 sentences · average 76", or nothing before the first sentence. */
export function sessionLine(scores: number[]): string | null {
  if (!scores.length) return null;
  return `This session: ${scores.length} sentence${scores.length === 1 ? "" : "s"} · average ${average(scores)}`;
}
