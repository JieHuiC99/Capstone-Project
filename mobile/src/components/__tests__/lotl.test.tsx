import { render, screen } from "@testing-library/react-native";

import { LOTL_EMOTIONS, LOTL_SIZES, Lotl, lotlLabel } from "../lotl";
import { cameBack, LOTL_LINES } from "../../lib/lotl-lines";

// The phone's "remove animations" setting is on: the bob and pulse must not run.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => true,
}));

describe("FR-UI-03 Lotl mascot (ADR-012)", () => {
  test("test_FR_UI_03_there_are_ten_emotions_and_three_sizes", () => {
    expect(LOTL_EMOTIONS).toHaveLength(10);
    expect(LOTL_SIZES).toEqual({ sm: 48, md: 96, lg: 160 });
  });

  test.each(LOTL_EMOTIONS)("test_FR_UI_03_%s_renders_at_every_size_with_a_label", async (emotion) => {
    for (const size of ["sm", "md", "lg"] as const) {
      await render(<Lotl emotion={emotion} size={size} />);
      const image = screen.getByLabelText(lotlLabel(emotion));
      expect(image).toBeTruthy();
      expect(lotlLabel(emotion)).toMatch(/^Lotl the axolotl, /);
    }
  });

  test("test_FR_UI_03_decorative_lotl_is_hidden_from_screen_readers", async () => {
    await render(<Lotl emotion="happy" decorative />);
    expect(screen.queryByLabelText(lotlLabel("happy"))).toBeNull();
  });

  test("test_FR_UI_03_speech_bubble_shows_the_line", async () => {
    await render(<Lotl emotion="listening" say={LOTL_LINES.listening} />);
    expect(screen.getByText(LOTL_LINES.listening)).toBeTruthy();
  });

  test("test_FR_UI_03_bubble_lines_are_eight_words_or_fewer", () => {
    for (const line of Object.values(LOTL_LINES)) {
      expect(line.split(/\s+/).length).toBeLessThanOrEqual(8);
    }
  });
});

describe("FR-UI-03 coming back after missed days", () => {
  const today = "2026-11-20";
  test("test_FR_UI_03_back_after_two_missed_days", () => {
    expect(cameBack([{ date: "2026-11-17", count: 5 }], 0, today, true)).toBe(true);
    expect(cameBack([{ date: "2026-11-15", count: 0 }], 0, today, true)).toBe(true); // nothing in the window
  });
  test("test_FR_UI_03_not_after_one_missed_day", () => {
    expect(cameBack([{ date: "2026-11-18", count: 5 }], 0, today, true)).toBe(false);
  });
  test("test_FR_UI_03_not_once_reviewed_today_or_brand_new", () => {
    expect(cameBack([{ date: "2026-11-10", count: 5 }], 3, today, true)).toBe(false);
    expect(cameBack([], 0, today, false)).toBe(false); // brand-new learner
  });
});
