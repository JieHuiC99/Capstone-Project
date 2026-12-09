// Phase 6 (FR-DASH-01/02): the Progress summary line and the words-learned milestone bar.
jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import { weekSummary, wordMilestone, WORD_MILESTONES, type Stats } from "../stats";

const readiness = (value: number | null) => ({
  value,
  components: { coverage: null, retention: null, mock: null },
  weights: {},
  formula: "",
});

describe("weekSummary", () => {
  test("test_FR_DASH_01_an_active_week_reads_as_one_line", () => {
    const s = weekSummary({ week: { days: 7, reviews: 42, talks: 3, practice_attempts: 0 }, readiness: readiness(68) });
    expect(s.line).toBe("This week: 42 reviews · 3 talks · 68% ready");
    expect(s.empty).toBe(false);
  });

  test("test_FR_DASH_01_singular_nouns_and_speaking_attempts", () => {
    const s = weekSummary({ week: { days: 7, reviews: 1, talks: 1, practice_attempts: 2 }, readiness: readiness(10) });
    expect(s.line).toBe("This week: 1 review · 1 talk · 2 speaking attempts · 10% ready");
    expect(weekSummary({ week: { days: 7, reviews: 0, talks: 0, practice_attempts: 1 }, readiness: readiness(null) }).line).toContain("1 speaking attempt");
  });

  test("test_FR_DASH_01_a_new_learner_sees_zeros_and_no_made_up_readiness", () => {
    const s = weekSummary({ week: { days: 7, reviews: 0, talks: 0, practice_attempts: 0 }, readiness: readiness(null) });
    expect(s.line).toBe("This week: 0 reviews · 0 talks");
    expect(s.empty).toBe(true);
  });

  test("test_FR_DASH_01_an_older_server_without_the_week_figures_reads_as_an_empty_week", () => {
    const s = weekSummary({ readiness: readiness(null) } as Pick<Stats, "week" | "readiness">);
    expect(s.line).toBe("This week: 0 reviews · 0 talks");
    expect(s.empty).toBe(true);
  });

  test("test_FR_DASH_02_readiness_of_zero_is_a_real_figure_not_a_missing_one", () => {
    expect(weekSummary({ week: { days: 7, reviews: 2, talks: 0, practice_attempts: 0 }, readiness: readiness(0) }).line).toContain("0% ready");
  });
});

describe("wordMilestone", () => {
  test("test_FR_DASH_01_halfway_between_two_milestones", () => {
    const m = wordMilestone(42, 680);
    expect(m.next).toBe(50);
    expect(m.progress).toBeCloseTo((42 - 25) / (50 - 25));
    expect(m.label).toBe("8 words to go until 50.");
  });

  test("test_FR_DASH_01_the_first_milestone_for_a_new_learner", () => {
    const m = wordMilestone(0, 680);
    expect(m).toMatchObject({ next: 10, progress: 0 });
    expect(m.label).toContain("first 10 words");
  });

  test("test_FR_DASH_01_the_last_step_is_the_whole_level", () => {
    const m = wordMilestone(600, 680);
    expect(m.next).toBe(680);
    expect(m.progress).toBeCloseTo((600 - 500) / (680 - 500));
    expect(wordMilestone(679, 680).label).toBe("1 word to go until 680.");
  });

  test("test_FR_DASH_01_a_small_level_does_not_overshoot_its_total", () => {
    expect(wordMilestone(3, 8).next).toBe(8);
    expect(wordMilestone(0, 8).label).toContain("first 8 words");
  });

  test("test_FR_DASH_01_a_finished_or_empty_level", () => {
    expect(wordMilestone(680, 680)).toMatchObject({ next: null, progress: 1, label: "All 680 words learned." });
    expect(wordMilestone(5, 0)).toMatchObject({ next: null, progress: 0 });
  });

  test("test_FR_DASH_01_milestones_are_in_order", () => {
    expect([...WORD_MILESTONES].sort((a, b) => a - b)).toEqual(WORD_MILESTONES);
  });
});
