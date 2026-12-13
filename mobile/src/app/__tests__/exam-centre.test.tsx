// Phase 6 (FR-CERT-03/04): the Exam centre for a brand-new account and for one with attempts.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/deck-tools", () => ({ saveDeckSettings: jest.fn() }));
jest.mock("@/lib/cert", () => ({ testHistory: jest.fn() }));
jest.mock("@/lib/exam", () => ({
  getPlan: jest.fn(),
  getExams: jest.fn(),
  listPapers: jest.fn(),
  weakPointCount: jest.fn(),
  startPaper: jest.fn(),
}));
jest.mock("@/lib/stats", () => ({ getStats: jest.fn(), readinessHelp: () => "Readiness explained." }));
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ profile: { target_language: "ja", level: "N5" } }),
}));
jest.mock("@/hooks/use-layout", () => ({
  ...jest.requireActual("@/hooks/use-layout"),
  useLayout: () => ({ wide: false, columns: 1, width: 375 }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { router } from "expo-router";

import ExamScreen from "@/app/exam";
import { testHistory } from "@/lib/cert";
import { getExams, getPlan, listPapers, weakPointCount } from "@/lib/exam";
import { getStats } from "@/lib/stats";

const exams = [{ id: "jlpt-n5", name: "JLPT N5", levels: ["N5"], url: "https://x", url_label: "x", sections: [], scoring: {}, note: "" }];
const plan = (over = {}) => ({
  language: "ja",
  level: "N5",
  exam_date: null,
  new_per_day: 10,
  desired_retention: 0.9,
  words_in_level: 680,
  words_started: 0,
  words_remaining: 680,
  workload: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${10 + i}`, reviews: 0, new: 10 })),
  ...over,
});
const stats = (over = {}) => ({
  readiness: { value: null, components: { coverage: 0, retention: null, mock: null }, weights: {}, formula: "" },
  ...over,
});

const open = async () => {
  await render(<ExamScreen />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  (getExams as jest.Mock).mockResolvedValue(exams);
  (listPapers as jest.Mock).mockResolvedValue([]);
  (testHistory as jest.Mock).mockResolvedValue([]);
  (weakPointCount as jest.Mock).mockResolvedValue(0);
  (getPlan as jest.Mock).mockResolvedValue(plan());
  (getStats as jest.Mock).mockResolvedValue(stats());
});

describe("a new account", () => {
  test("test_FR_CERT_04_without_an_exam_date_the_hero_asks_for_one", async () => {
    await open();
    expect(screen.getByRole("header", { name: "Get ready for JLPT N5" })).toBeTruthy();
    expect(screen.getByText(/Set your exam date to start a countdown/)).toBeTruthy();
  });

  test("test_FR_CERT_04_readiness_and_path_show_honest_empty_states", async () => {
    await open();
    expect(screen.getByText(/Learn a few words, review them, or take a mock exam/)).toBeTruthy();
    expect(screen.getByLabelText("Step 1: Mock exam. Not taken yet")).toBeTruthy();
    expect(screen.getByLabelText("Step 2: Past paper. None yet")).toBeTruthy();
    expect(screen.getByLabelText("Step 3: Weak points. Nothing flagged")).toBeTruthy();
    expect(screen.queryByText("Exams you have sat")).toBeNull();
  });

  test("test_FR_CERT_04_the_hero_action_and_first_step_open_the_mock_exam", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Take a mock exam"));
    expect(router.push).toHaveBeenCalledWith("/cert");
    await fireEvent.press(screen.getByLabelText("Step 1: Mock exam. Not taken yet"));
    expect(router.push).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByLabelText("Step 3: Weak points. Nothing flagged"));
    expect(router.push).toHaveBeenLastCalledWith("/weak-points");
  });
});

describe("an account with an exam date and attempts", () => {
  beforeEach(() => {
    (getPlan as jest.Mock).mockResolvedValue(
      plan({ exam_date: "2026-12-31", days_left: 22, words_started: 120, predicted_known_on_exam_day: 0.7, recall_if_you_keep_reviewing: 0.9, recall_if_you_stop_today: 0.4, new_per_day_needed: 25, message: "To start every N5 word before your exam, raise new cards to 25 a day (now 10)." }),
    );
    (getStats as jest.Mock).mockResolvedValue(
      stats({ readiness: { value: 62, components: { coverage: 0.4, retention: 0.8, mock: 0.7 }, weights: {}, formula: "" } }),
    );
    (testHistory as jest.Mock).mockResolvedValue([
      { id: 9, level: "N5", score: "16", max_score: "25", started_at: "2026-12-08T09:00:00Z", submitted_at: "2026-12-08T09:20:00Z", percent: 64, passed: true },
    ]);
    (weakPointCount as jest.Mock).mockResolvedValue(3);
  });

  test("test_FR_CERT_04_countdown_readiness_and_pace_come_from_the_data", async () => {
    await open();
    expect(screen.getByRole("header", { name: "22 days to JLPT N5" })).toBeTruthy();
    expect(screen.getByText("62%")).toBeTruthy(); // the readiness ring
    expect(screen.getByLabelText("Words learned: 40%")).toBeTruthy();
    expect(screen.getByLabelText("Recall (10+ reviews): 80%")).toBeTruthy();
    expect(screen.getByLabelText("Latest mock exam: 70%")).toBeTruthy();
    expect(screen.getByText(/10 new cards a day/)).toBeTruthy();
    expect(screen.getByText(/predicted to know 70% on exam day/)).toBeTruthy();
    expect(screen.getByLabelText("Use 25 new cards a day")).toBeTruthy();
  });

  test("test_FR_CERT_04_the_path_and_history_show_pass_badges", async () => {
    await open();
    expect(screen.getByLabelText("Step 1: Mock exam. 1 taken · last 64%")).toBeTruthy();
    expect(screen.getByLabelText("Step 3: Weak points. 3 to fix")).toBeTruthy();
    expect(screen.getByText("Exams you have sat")).toBeTruthy();
    expect(screen.getByText("Pass")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Mock exam N5,/));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/cert/[id]", params: { id: "9" } });
  });
});
