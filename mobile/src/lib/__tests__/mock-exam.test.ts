// Phase 6 (FR-CERT-01): the countdown, navigator, section grouping, verdict and saved run.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AttemptSummary, MockResult, Question } from "../cert";
import {
  clearRun,
  deadlineFor,
  isAnswered,
  loadRun,
  navState,
  nextUnanswered,
  remainingSeconds,
  saveRun,
  scoreHistory,
  sectionGroups,
  sectionPosition,
  unansweredCount,
  verdict,
} from "../mock-exam";

const q = (id: string, section: Question["section"], type: Question["type"] = "grammar"): Question =>
  type === "free_text"
    ? { id, type, section, prompt: id }
    : { id, type, section, prompt: id, options: ["a", "b", "c", "d"] };

const QUESTIONS = [q("v1", "vocabulary"), q("v2", "vocabulary"), q("g1", "grammar"), q("r1", "reading", "reading"), q("w1", "writing", "free_text")];

describe("countdown", () => {
  test("test_FR_CERT_01_remaining_seconds_counts_down_and_never_goes_negative", () => {
    const deadline = 100_000;
    expect(remainingSeconds(deadline, 40_000)).toBe(60);
    expect(remainingSeconds(deadline, 99_001)).toBe(1); // rounded up: 0:01 lasts a whole second
    expect(remainingSeconds(deadline, 100_000)).toBe(0);
    expect(remainingSeconds(deadline, 250_000)).toBe(0);
  });

  test("test_FR_CERT_01_deadline_is_the_start_plus_the_time_limit", () => {
    expect(deadlineFor(1_000, 25)).toBe(1_000 + 25 * 60_000);
  });
});

describe("sections and navigator", () => {
  test("test_FR_CERT_01_questions_group_by_section_in_order", () => {
    const groups = sectionGroups(QUESTIONS, { vocabulary: "Vocabulary", grammar: "Grammar" });
    expect(groups.map((g) => [g.id, g.indexes])).toEqual([
      ["vocabulary", [0, 1]],
      ["grammar", [2]],
      ["reading", [3]],
      ["writing", [4]],
    ]);
    expect(groups[0].name).toBe("Vocabulary");
    expect(groups[2].name).toBe("Reading"); // no name given: the id, capitalised
  });

  test("test_FR_CERT_01_position_in_the_section", () => {
    const groups = sectionGroups(QUESTIONS);
    expect(sectionPosition(groups, 1)).toMatchObject({ position: 2, total: 2 });
    expect(sectionPosition(groups, 2)).toMatchObject({ position: 1, total: 1 });
    expect(sectionPosition(groups, 99)).toBeNull();
  });

  test("test_FR_CERT_01_navigator_marks_current_answered_and_open", () => {
    const answers = { v1: 2, w1: "  " };
    expect(navState(QUESTIONS, answers, 0, 1)).toBe("answered");
    expect(navState(QUESTIONS, answers, 1, 1)).toBe("current");
    expect(navState(QUESTIONS, answers, 4, 1)).toBe("open"); // a blank text box is not an answer
  });

  test("test_FR_CERT_01_answer_zero_counts_as_answered_blanks_do_not", () => {
    expect(isAnswered(0)).toBe(true);
    expect(isAnswered("")).toBe(false);
    expect(isAnswered("  ")).toBe(false);
    expect(isAnswered(undefined)).toBe(false);
    expect(unansweredCount(QUESTIONS, { v1: 0, v2: 3, g1: "" })).toBe(3);
  });

  test("test_FR_CERT_01_next_unanswered_wraps_round_and_ends_when_all_are_answered", () => {
    const answers = { v1: 0, v2: 1, g1: 2 };
    expect(nextUnanswered(QUESTIONS, answers, 0)).toBe(3);
    expect(nextUnanswered(QUESTIONS, { ...answers, r1: 1, w1: "x" }, 0)).toBeNull();
    expect(nextUnanswered(QUESTIONS, { v2: 1, g1: 2, r1: 1, w1: "x" }, 4)).toBe(0); // wraps to the start
  });
});

describe("result", () => {
  const base: MockResult = { sections: [], points: 14, max: 25, percent: 56, pass_percent: 44, passed: true };

  test("test_FR_CERT_01_verdict_for_pass_not_yet_and_no_pass_mark", () => {
    expect(verdict(base)).toMatchObject({ title: "You passed", tone: "pass" });
    expect(verdict({ ...base, percent: 30, passed: false })).toMatchObject({ title: "Not there yet", tone: "fail" });
    const none = verdict({ ...base, pass_percent: null, passed: null });
    expect(none.tone).toBe("plain");
    expect(none.line).toContain("no published pass mark");
  });

  test("test_FR_CERT_01_score_history_is_oldest_first_and_skips_unsubmitted_tests", () => {
    const row = (id: number, submitted: string | null, percent: number | null): AttemptSummary => ({
      id,
      level: "N5",
      score: null,
      max_score: null,
      started_at: "2026-12-01T00:00:00Z",
      submitted_at: submitted,
      percent,
      passed: null,
    });
    const points = scoreHistory([
      row(1, "2026-12-05T10:00:00Z", 80),
      row(2, null, null),
      row(3, "2026-12-01T10:00:00Z", 40),
    ]);
    expect(points).toEqual([
      { date: "2026-12-01T10:00:00Z", percent: 40 },
      { date: "2026-12-05T10:00:00Z", percent: 80 },
    ]);
  });
});

describe("the saved run", () => {
  beforeEach(async () => AsyncStorage.clear());

  test("test_FR_CERT_01_run_survives_a_reload_and_is_cleared_after_submitting", async () => {
    expect(await loadRun(7)).toBeNull();
    await saveRun(7, { beganAt: 5_000, answers: { v1: 2 } });
    expect(await loadRun(7)).toEqual({ beganAt: 5_000, answers: { v1: 2 } });
    expect(await loadRun(8)).toBeNull(); // another exam is separate
    await clearRun(7);
    expect(await loadRun(7)).toBeNull();
  });

  test("test_FR_CERT_01_a_damaged_saved_run_is_ignored", async () => {
    await AsyncStorage.setItem("mock.run.v1.9", "{not json");
    expect(await loadRun(9)).toBeNull();
    await AsyncStorage.setItem("mock.run.v1.9", JSON.stringify({ answers: {} })); // no start time
    expect(await loadRun(9)).toBeNull();
  });
});
