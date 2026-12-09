// Phase 6: the shared result card of Shadowing and Listening, and the Kana lesson thumbnail.
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { LessonThumb, THUMB_MAX } from "../lesson-thumb";
import { PracticeSummary } from "../practice-summary";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const HIDDEN = { includeHiddenElements: true };

describe("PracticeSummary", () => {
  test("test_FR_VOICE_06_shows_the_score_title_detail_and_extra_content", async () => {
    await render(
      <PracticeSummary score={84} title="You got smoother" detail="Round 3 beat round 1 by 24 points.">
        <Text>round list</Text>
      </PracticeSummary>,
    );
    expect(screen.getByLabelText("Score 84 out of 100")).toBeTruthy();
    expect(screen.getByText("You got smoother")).toBeTruthy();
    expect(screen.getByText("Round 3 beat round 1 by 24 points.")).toBeTruthy();
    expect(screen.getByText("round list")).toBeTruthy();
  });

  test("test_FR_VOICE_06_detail_is_optional", async () => {
    await render(<PracticeSummary score={40} title="Keep practising" />);
    expect(screen.getByText("Keep practising")).toBeTruthy();
  });
});

describe("LessonThumb", () => {
  const kana = ["あ", "い", "う", "え", "お"];

  test("test_FR_CONT_03_a_completed_lesson_is_all_learnt", async () => {
    await render(<LessonThumb kana={kana} learnt={0} status="completed" />);
    expect(screen.getAllByTestId(/^thumb-\d-learnt$/, HIDDEN)).toHaveLength(5);
  });

  test("test_FR_CONT_03_the_next_lesson_shades_the_letters_already_learnt", async () => {
    await render(<LessonThumb kana={kana} learnt={2} status="available" />);
    expect(screen.getAllByTestId(/^thumb-\d-learnt$/, HIDDEN)).toHaveLength(2);
    expect(screen.getAllByTestId(/^thumb-\d-available$/, HIDDEN)).toHaveLength(3);
  });

  test("test_FR_CONT_03_a_locked_lesson_shows_its_letters_greyed", async () => {
    await render(<LessonThumb kana={kana} learnt={0} status="locked" />);
    expect(screen.getAllByTestId(/^thumb-\d-locked$/, HIDDEN)).toHaveLength(5);
  });

  test("test_FR_CONT_03_a_long_lesson_is_cut_with_a_count", async () => {
    const long = Array.from({ length: 12 }, (_, i) => String.fromCharCode(0x3042 + i * 2));
    await render(<LessonThumb kana={long} learnt={0} status="available" />);
    expect(screen.getAllByTestId(/^thumb-/, HIDDEN)).toHaveLength(THUMB_MAX);
    expect(screen.getByText("+4", HIDDEN)).toBeTruthy();
  });
});
