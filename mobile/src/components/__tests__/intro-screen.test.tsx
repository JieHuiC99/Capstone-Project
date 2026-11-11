import { fireEvent, render, screen } from "@testing-library/react-native";

import IntroScreen, { SLIDES } from "@/app/intro";

const mockMarkSeen = jest.fn(() => Promise.resolve());

jest.mock("@/providers/intro-provider", () => ({
  useIntro: () => ({ seen: false, markSeen: mockMarkSeen }),
}));

describe("FR-UI-04 first-run walkthrough", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_FR_UI_04_shows_the_three_areas", async () => {
    await render(<IntroScreen />);
    for (const slide of SLIDES) expect(screen.getByText(slide.title)).toBeTruthy();
    expect(SLIDES.map((s) => s.eyebrow)).toEqual(["Review", "Learn", "Progress"]);
  });

  test("test_FR_UI_04_skip_marks_it_seen", async () => {
    await render(<IntroScreen />);
    await fireEvent.press(screen.getByText("Skip"));
    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  });

  test("test_FR_UI_04_next_steps_through_then_finishes", async () => {
    await render(<IntroScreen />);
    await fireEvent.press(screen.getByLabelText("Next"));
    await fireEvent.press(screen.getByLabelText("Next"));
    expect(mockMarkSeen).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Let's start"));
    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  });
});
