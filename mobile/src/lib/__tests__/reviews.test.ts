import { answerDuration, MAX_ANSWER_MS } from "../reviews";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

describe("FR-FSRS-02 answer time", () => {
  test("test_FR_FSRS_02_real_answer_times_are_kept", () => {
    expect(answerDuration(4200.4)).toBe(4200);
    expect(answerDuration(0)).toBe(0);
    expect(answerDuration(MAX_ANSWER_MS)).toBe(MAX_ANSWER_MS);
  });

  test("test_FR_FSRS_02_card_left_on_screen_sends_unknown_not_a_huge_time", () => {
    expect(answerDuration(MAX_ANSWER_MS + 1)).toBeNull();
    expect(answerDuration(3 * 60 * 60 * 1000)).toBeNull();
    expect(answerDuration(-10)).toBeNull();
    expect(answerDuration(Number.NaN)).toBeNull();
    expect(answerDuration(null)).toBeNull();
  });
});
