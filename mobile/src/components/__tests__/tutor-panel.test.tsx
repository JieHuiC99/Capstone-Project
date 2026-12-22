// FR-LIVE-04: the panel a tutor sees in a live room, with the payload /tutor-panel/ really sends.
import { render, screen } from "@testing-library/react-native";

import { TutorPanel } from "@/components/tutor-panel";
import type { LearnerSummary } from "@/lib/tutoring";

const link = {} as LearnerSummary["link"];
const progress = (streak: number, rate: number | null, n: number): LearnerSummary["progress"] => ({
  streak,
  retention: { rate, n },
  cards: { total: 21, due_now: 6 },
  learner_model: { expected_recall: null, at_risk: [] },
});

describe("FR_LIVE_04 tutor panel", () => {
  test("FR_LIVE_04_retention_is_shown_as_a_percentage", async () => {
    await render(<TutorPanel panel={{ link, progress: progress(3, 0.875, 16) }} />);
    expect(screen.getByText("Streak 3 days · retention 88%")).toBeTruthy();
  });

  test("FR_LIVE_04_no_retention_figure_before_there_are_enough_reviews", async () => {
    await render(<TutorPanel panel={{ link, progress: progress(1, null, 0) }} />);
    expect(screen.getByText("Streak 1 day")).toBeTruthy();
    expect(screen.queryByText(/NaN|retention/)).toBeNull();
  });

  test("FR_LIVE_04_only_shared_scopes_are_listed", async () => {
    await render(<TutorPanel panel={{ link }} />);
    expect(screen.getByText("Nothing is shared right now.")).toBeTruthy();
  });
});
