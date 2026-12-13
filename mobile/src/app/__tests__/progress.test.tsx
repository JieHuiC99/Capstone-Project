// Phase 6 (FR-DASH-01/02): Progress is useful on day one and for an experienced learner, and every
// figure comes from the learner's own data.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/deck-tools", () => ({ getHeatmap: jest.fn(), heatLevel: () => 0 }));
jest.mock("@/lib/learner-model", () => ({ getLearnerModel: jest.fn() }));
jest.mock("@/lib/stats", () => ({ ...jest.requireActual("@/lib/stats"), getStats: jest.fn() }));
jest.mock("@/components/charts", () => ({ ReviewsBarChart: () => null, ScoreLineChart: () => null, StateBar: () => null }));
jest.mock("@/components/learner-model", () => ({ ForecastBars: () => null, SkillsRadar: () => null }));
jest.mock("@/components/heatmap", () => ({ ReviewHeatmap: () => null }));
jest.mock("@/providers/profile-provider", () => ({ useProfile: () => ({ profile: { target_language: "ja", level: "N5" } }) }));
jest.mock("@/hooks/use-layout", () => ({
  ...jest.requireActual("@/hooks/use-layout"),
  useLayout: () => ({ wide: false, columns: 1, width: 375 }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { router } from "expo-router";

import ProgressScreen from "@/app/(tabs)/progress";
import { getHeatmap } from "@/lib/deck-tools";
import { getLearnerModel } from "@/lib/learner-model";
import { getStats } from "@/lib/stats";

const retention = (n: number, rate: number | null) => ({ n, recalled: Math.round(n * (rate ?? 0)), rate, ci95: null, predicted_recall: null });

const stats = (over: Record<string, unknown> = {}) => ({
  generated_at: "",
  days: 30,
  time_zone: "UTC",
  streak: 0,
  today: { reviews: 0, conversation_turns: 0, practice_attempts: 0, goal: { reviews: 10, speaking_or_chat: 1 }, goal_met: false },
  week: { days: 7, reviews: 0, talks: 0, practice_attempts: 0 },
  badges: [],
  reviews_per_day: [],
  retention: retention(0, null),
  retention_recent: retention(0, null),
  desired_retention: 0.9,
  cards: { total: 0, due_now: 0, learning: 0, review: 0, relearning: 0 },
  coverage: { level: "N5", items: 680, in_review: 0, rate: 0 },
  voice_practice: { n: 0, mean_score: null },
  mock_tests: [],
  readiness: { value: null, components: { coverage: 0, retention: null, mock: null }, weights: {}, formula: "" },
  ...over,
});

const open = async () => {
  await render(<ProgressScreen />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  // The screen remembers the last tab while the app is open, so each test starts on Overview.
  await fireEvent.press(screen.getByLabelText("Overview"));
};

beforeEach(() => {
  jest.clearAllMocks();
  (getLearnerModel as jest.Mock).mockResolvedValue(null);
  (getHeatmap as jest.Mock).mockResolvedValue(null);
});

describe("an experienced learner", () => {
  beforeEach(() => {
    (getStats as jest.Mock).mockResolvedValue(
      stats({
        streak: 6,
        week: { days: 7, reviews: 42, talks: 3, practice_attempts: 0 },
        cards: { total: 120, due_now: 7, learning: 5, review: 60, relearning: 1 },
        coverage: { level: "N5", items: 680, in_review: 42, rate: 0.06 },
        retention: retention(80, 0.9),
        readiness: { value: 68, components: { coverage: 0.4, retention: 0.9, mock: 0.7 }, weights: {}, formula: "" },
      }),
    );
  });

  test("test_FR_DASH_01_the_hero_sums_up_the_week_from_real_figures", async () => {
    await open();
    expect(screen.getByRole("header", { name: "This week: 42 reviews · 3 talks · 68% ready" })).toBeTruthy();
    expect(screen.getByText(/a little every day beats a lot/)).toBeTruthy();
  });

  test("test_FR_DASH_01_the_hero_action_studies_the_due_cards", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Review 7 due cards"));
    expect(router.push).toHaveBeenCalledWith("/study");
  });

  test("test_FR_DASH_01_words_learned_has_a_milestone_bar", async () => {
    await open();
    expect(screen.getByText("42 of 680")).toBeTruthy();
    expect(screen.getByText("8 words to go until 50.")).toBeTruthy();
  });

  test("test_FR_DASH_01_recall_is_shown_with_how_it_is_calculated", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Memory"));
    expect(screen.getAllByText("90%").length).toBeGreaterThan(0); // the key figure and the detail
    expect(screen.getByText(/80 reviews/.test("") ? "" : /of your reviews of cards that had already left the learning steps/)).toBeTruthy();
    expect(screen.getByText(/How it is calculated/)).toBeTruthy();
  });
});

describe("a brand-new learner", () => {
  beforeEach(() => {
    (getStats as jest.Mock).mockResolvedValue(stats());
  });

  test("test_FR_DASH_01_the_hero_is_honest_and_points_to_something_to_do", async () => {
    await open();
    expect(screen.getByRole("header", { name: "This week: 0 reviews · 0 talks" })).toBeTruthy();
    expect(screen.getByText(/Nothing yet this week/)).toBeTruthy();
    expect(screen.queryByText(/% ready/)).toBeNull(); // no invented readiness
    await fireEvent.press(screen.getByLabelText("Talk with Lotl"));
    expect(router.push).toHaveBeenCalledWith("/chat");
  });

  test("test_FR_DASH_01_the_milestone_bar_starts_at_the_first_goal", async () => {
    await open();
    expect(screen.getByText("0 of 680")).toBeTruthy();
    expect(screen.getByText(/Learn your first 10 words/)).toBeTruthy();
  });

  test("test_FR_DASH_01_recall_says_it_needs_ten_reviews_and_why", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Memory"));
    expect(screen.getByText(/Recall appears after 10 reviews/)).toBeTruthy();
    expect(screen.getByText(/you have 0/)).toBeTruthy();
    expect(screen.getByText(/Fewer than 10 reviews say more about luck than memory/)).toBeTruthy();
  });
});
