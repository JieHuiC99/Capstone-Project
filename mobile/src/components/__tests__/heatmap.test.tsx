import { render, screen } from "@testing-library/react-native";

import { ReviewHeatmap } from "../heatmap";

jest.mock("../../lib/api", () => ({ apiFetch: jest.fn(), accessToken: jest.fn(), ApiError: class extends Error {} }));
jest.mock("../../lib/config", () => ({ config: { apiBaseUrl: "http://test" } }));
jest.mock("expo-file-system", () => ({ File: class {} }));

const days = Array.from({ length: 30 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 9, 22 + i)).toISOString().slice(0, 10),
  count: i % 3 === 0 ? 10 : 0,
}));

describe("FR-DASH-04 review heatmap", () => {
  test("test_FR_DASH_04_summary_is_read_to_screen_readers_and_streaks_shown", async () => {
    await render(
      <ReviewHeatmap
        data={{ days, current_streak: 1, longest_streak: 4, active_days: 10, total_reviews: 100, max_per_day: 10 }}
      />,
    );
    expect(screen.getByLabelText(/100 reviews on 10 days in the last 30 days/)).toBeTruthy();
    expect(screen.getByText("4 d")).toBeTruthy();
    expect(screen.getByText("Tap a day")).toBeTruthy();
  });
});
