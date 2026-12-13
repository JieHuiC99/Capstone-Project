// FR-FSRS-07: study settings in plain words; the technical ones sit under Advanced.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/lib/deck-tools", () => ({
  getDeckSettings: jest.fn().mockResolvedValue({
    new_per_day: 10,
    max_reviews_per_day: 200,
    learning_steps: [1, 10],
    relearning_steps: [10],
    maximum_interval_days: 36500,
    leech_threshold: 8,
    desired_retention: null,
    profile_retention: 0.9,
    new_order: "sequence",
    card_types: [],
  }),
  saveDeckSettings: jest.fn(),
}));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    fieldErrors = {};
  },
  errorMessage: (e: Error) => e.message,
}));
jest.mock("@/providers/profile-provider", () => ({ useProfile: () => ({ profile: { target_language: "ja" } }) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import DeckOptionsScreen from "../deck-options";

describe("Study settings", () => {
  test("test_FR_FSRS_07_plain_words_first_and_no_scheduler_jargon", async () => {
    await render(<DeckOptionsScreen />);
    expect(await screen.findByText("How you study")).toBeTruthy();
    expect(screen.getByText("How much you want to remember")).toBeTruthy();
    expect(screen.getByText(/How many brand-new cards you start each day/)).toBeTruthy();
    expect(screen.queryByText(/FSRS|Anki/i)).toBeNull();
    expect(screen.queryByText(/Learning steps|Desired retention|Leech/)).toBeNull();
    // the technical ones are hidden until asked for
    expect(screen.queryByText("Longest wait between reviews (days)")).toBeNull();
  });

  test("test_FR_FSRS_07_advanced_explains_each_setting", async () => {
    await render(<DeckOptionsScreen />);
    await act(async () => {
      await fireEvent.press(await screen.findByTestId("advanced-toggle"));
    });
    expect(screen.getByText("Longest wait between reviews (days)")).toBeTruthy();
    expect(screen.getByText(/No card is ever pushed further away than this/)).toBeTruthy();
    expect(screen.getByText(/means after 1 minute/)).toBeTruthy();
  });
});
