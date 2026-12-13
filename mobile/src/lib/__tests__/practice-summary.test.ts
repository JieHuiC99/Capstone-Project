// Phase 6: how Shadowing and Listening sum up a round.
import { average, HEADLINE, sessionLine, shadowSummary, toneFor } from "../practice-summary";

describe("scores", () => {
  test("test_FR_VOICE_06_tone_bands_match_the_ring_colours", () => {
    expect(toneFor(100)).toBe("great");
    expect(toneFor(80)).toBe("great");
    expect(toneFor(79)).toBe("good");
    expect(toneFor(50)).toBe("good");
    expect(toneFor(49)).toBe("low");
    expect(toneFor(0)).toBe("low");
    expect(HEADLINE.great).toBe("Excellent");
  });

  test("test_FR_VOICE_06_average_rounds_and_handles_no_scores", () => {
    expect(average([70, 81, 90])).toBe(80);
    expect(average([1, 2])).toBe(2);
    expect(average([])).toBe(0);
  });
});

describe("shadowing summary", () => {
  test("test_FR_VOICE_06_smoother_after_three_rounds", () => {
    const s = shadowSummary([60, 72, 84])!;
    expect(s).toMatchObject({ first: 60, last: 84, best: 84, average: 72, improvement: 24, title: "You got smoother" });
    expect(s.line).toBe("Round 3 beat round 1 by 24 points (60 → 84).");
  });

  test("test_FR_VOICE_06_holding_steady_is_not_called_progress", () => {
    const s = shadowSummary([80, 78, 82])!;
    expect(s.improvement).toBe(2);
    expect(s.title).toBe("Excellent"); // a last score of 82 reads as excellent, not "smoother"
    expect(s.line).toBe("You held your level across 3 rounds (80 → 82).");
  });

  test("test_FR_VOICE_06_a_worse_last_round_is_said_plainly", () => {
    const s = shadowSummary([85, 70, 60])!;
    expect(s.improvement).toBe(-25);
    expect(s.line).toBe("The last round was 25 points lower than the first (85 → 60). Try the sentence once more.");
    expect(s.best).toBe(85);
  });

  test("test_FR_VOICE_06_one_round_has_no_improvement_and_none_gives_nothing", () => {
    expect(shadowSummary([55])).toMatchObject({ improvement: null, line: "Your last round scored 55.", title: HEADLINE.good });
    expect(shadowSummary([])).toBeNull();
  });
});

describe("listening session", () => {
  test("test_FR_VOICE_05_session_line_counts_sentences_and_averages", () => {
    expect(sessionLine([])).toBeNull();
    expect(sessionLine([90])).toBe("This session: 1 sentence · average 90");
    expect(sessionLine([100, 50, 75])).toBe("This session: 3 sentences · average 75");
  });
});

describe("shadowing feedback each round (13 Dec)", () => {
  const { roundFeedback } = require("@/lib/practice-summary") as typeof import("@/lib/practice-summary");
  const words = [
    { surface: "妹", reading: "いもうと", ok: false },
    { surface: "は", reading: "は", ok: true },
  ];
  test("marks the words whose sounds did not come through, with a tip", () => {
    const fb = roundFeedback({ transcript: "いもとは", score: 72, words });
    expect(fb.heard).toBe("いもとは");
    expect(fb.focus).toEqual([{ surface: "妹", reading: "いもうと" }]);
    expect(fb.tip).toMatch(/marked words/);
  });
  test("a clean round and an empty one get their own tips", () => {
    expect(roundFeedback({ transcript: "妹は", score: 100, words: words.map((w) => ({ ...w, ok: true })) }).tip).toMatch(/clearly/);
    expect(roundFeedback({ transcript: " ", score: 0, words }).tip).toMatch(/Nothing came through/);
  });
});
