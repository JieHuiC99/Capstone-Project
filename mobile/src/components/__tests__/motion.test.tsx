import { render, screen } from "@testing-library/react-native";

import { Confetti, CountUp } from "../motion";

// The phone's "remove animations" setting is on.
jest.mock("react-native-reanimated", () => ({
  __esModule: true, // keep `import Animated from` working after the spread
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => true,
}));

describe("ADR-009 motion respects reduced motion (NFR-USAB)", () => {
  test("test_FR_UI_02_count_up_shows_the_final_value_at_once", async () => {
    await render(<CountUp value={42} suffix="%" />);
    expect(screen.getByText("42%")).toBeTruthy();
  });

  test("test_FR_UI_02_confetti_is_skipped", async () => {
    await render(<Confetti />);
    expect(screen.toJSON()).toBeNull();
  });
});
