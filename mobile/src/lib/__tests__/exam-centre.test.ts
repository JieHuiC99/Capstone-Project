// Phase 6 (FR-CERT-03/04): the Exam centre's countdown, path and history are built from real data.
jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import type { AttemptSummary } from "../cert";
import type { PaperAttempt } from "../exam";
import { attemptRows, countdown, formatDate, pathSteps } from "../exam-centre";

const mock = (id: number, submitted: string | null, percent: number | null, passed: boolean | null): AttemptSummary => ({
  id,
  level: "N5",
  score: null,
  max_score: null,
  started_at: "2026-12-01T00:00:00Z",
  submitted_at: submitted,
  percent,
  passed,
});

const paper = (id: number, created: string, result: PaperAttempt["result"], marked: string | null = null): PaperAttempt => ({
  id,
  exam: "jlpt-n5",
  exam_name: "JLPT N5",
  label: `Paper ${id}`,
  sections: [],
  answers: {},
  seconds: {},
  answer_key: {},
  result,
  note: "",
  url: "",
  created_at: created,
  marked_at: marked,
});

const result = (total: number, passed: boolean | undefined): NonNullable<PaperAttempt["result"]> => ({
  sections: {},
  groups: [],
  total,
  total_max: 180,
  percent: 50,
  wrong: [],
  passed,
  estimate: true,
});

describe("countdown", () => {
  test("test_FR_CERT_04_days_to_the_exam", () => {
    const c = countdown(23, "2026-12-31", "JLPT N5");
    expect(c.title).toBe("23 days to JLPT N5");
    expect(c.body).toContain("31 Dec 2026");
    expect(c.state).toBe("counting");
    expect(countdown(1, "2026-12-10", "JLPT N5").title).toBe("1 day to JLPT N5");
  });

  test("test_FR_CERT_04_exam_day_and_a_date_that_has_passed", () => {
    expect(countdown(0, "2026-12-09", "TOPIK I").title).toBe("TOPIK I is today");
    const past = countdown(-3, "2026-12-06", "TOPIK I");
    expect(past.state).toBe("past");
    expect(past.title).toBe("Your exam date has passed");
  });

  test("test_FR_CERT_04_no_date_asks_for_one_instead_of_inventing_a_countdown", () => {
    const none = countdown(undefined, null, "HSK 1");
    expect(none).toMatchObject({ title: "Get ready for HSK 1", state: "none" });
    expect(none.body).toContain("Set your exam date");
  });

  test("test_FR_CERT_04_dates_do_not_shift_with_the_time_zone", () => {
    expect(formatDate("2026-12-06")).toBe("6 Dec 2026");
    expect(formatDate("2026-01-01")).toBe("1 Jan 2026");
    expect(formatDate("not a date")).toBe("not a date");
  });
});

describe("history", () => {
  test("test_FR_CERT_03_mock_exams_and_papers_are_listed_together_newest_first_with_badges", () => {
    const rows = attemptRows(
      [mock(1, "2026-12-02T10:00:00Z", 70, true), mock(2, "2026-12-08T10:00:00Z", 30, false), mock(3, null, null, null)],
      [paper(7, "2026-12-05T00:00:00Z", result(100, true), "2026-12-05T01:00:00Z"), paper(8, "2026-12-07T00:00:00Z", null)],
    );
    expect(rows.map((r) => r.key)).toEqual(["mock-2", "paper-8", "paper-7", "mock-1"]); // unsubmitted mock left out
    expect(rows.map((r) => r.badge)).toEqual(["notyet", "progress", "pass", "pass"]);
    expect(rows[0]).toMatchObject({ title: "Mock exam N5", score: "30%", target: { pathname: "/cert/[id]", id: 2 } });
    expect(rows[2]).toMatchObject({ score: "100/180", target: { pathname: "/paper/[id]", id: 7 } });
  });

  test("test_FR_CERT_03_a_paper_without_a_pass_rule_has_no_badge_and_the_list_is_capped", () => {
    const rows = attemptRows([], [paper(1, "2026-12-01T00:00:00Z", result(90, undefined), "2026-12-01T01:00:00Z")]);
    expect(rows[0].badge).toBeNull();
    const many = Array.from({ length: 12 }, (_, i) => mock(i, `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00Z`, 50, true));
    expect(attemptRows(many, [], 5)).toHaveLength(5);
    expect(attemptRows([], [])).toEqual([]);
  });
});

describe("path", () => {
  test("test_FR_CERT_03_a_new_learner_starts_at_step_one", () => {
    const steps = pathSteps({ mocks: [], papers: [], weakCount: null });
    expect(steps.map((s) => s.id)).toEqual(["mock", "paper", "weak"]);
    expect(steps.map((s) => s.done)).toEqual([false, false, false]);
    expect(steps[0].status).toBe("Not taken yet");
    expect(steps[2].status).toBe("–"); // not loaded: never a made-up count
  });

  test("test_FR_CERT_03_steps_show_real_counts", () => {
    const steps = pathSteps({
      mocks: [mock(2, "2026-12-08T10:00:00Z", 64, true), mock(1, "2026-12-01T10:00:00Z", 40, false)],
      papers: [paper(1, "2026-12-01T00:00:00Z", result(100, true)), paper(2, "2026-12-02T00:00:00Z", null)],
      weakCount: 4,
    });
    expect(steps[0]).toMatchObject({ status: "2 taken · last 64%", done: true });
    expect(steps[1]).toMatchObject({ status: "1 marked", done: true });
    expect(steps[2]).toMatchObject({ status: "4 to fix", done: false });
    expect(pathSteps({ mocks: [], papers: [], weakCount: 0 })[2]).toMatchObject({ status: "Nothing flagged", done: true });
  });
});
