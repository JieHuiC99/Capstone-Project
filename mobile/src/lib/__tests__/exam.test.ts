import { answeredCount, clock } from "../exam";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

describe("FR-CERT-03 answer sheet helpers", () => {
  test("test_FR_CERT_03_section_timer_format", () => {
    expect(clock(20 * 60)).toBe("20:00");
    expect(clock(65)).toBe("1:05");
    expect(clock(-30)).toBe("-0:30"); // over the official time
  });

  test("test_FR_CERT_03_answered_count_ignores_blanks", () => {
    expect(answeredCount([1, null, 3, null])).toBe(2);
    expect(answeredCount(undefined)).toBe(0);
  });
});
