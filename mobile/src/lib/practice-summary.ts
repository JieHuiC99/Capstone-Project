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

/** What one shadowing round tells the learner about their pronunciation (13 Dec). */
export type RoundFeedback = { heard: string; focus: { surface: string; reading: string }[]; tip: string };

/**
 * Pure helper (tested): feedback for one shadowing round from the server's word-level scoring:
 * what was heard, the words whose sounds did not come through, and one tip for the next round.
 */
export function roundFeedback(result: { transcript: string; score: number; words: { surface: string; reading: string; ok: boolean }[] }): RoundFeedback {
  const focus = result.words.filter((w) => !w.ok && w.surface.trim()).map(({ surface, reading }) => ({ surface, reading }));
  const heard = result.transcript.trim();
  let tip: string;
  if (!heard) tip = "Nothing came through. Start speaking as soon as the voice stops, a little louder.";
  else if (!focus.length) tip = "Every word came through clearly. Now match the voice's speed and melody.";
  else if (result.score >= 70) tip = "Nearly there: say the marked words more slowly, sound by sound.";
  else tip = "Listen once more, then copy the marked words first before the whole sentence.";
  return { heard, focus: focus.slice(0, 5), tip };
}
