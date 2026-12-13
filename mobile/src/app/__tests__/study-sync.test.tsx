// FR-FSRS-05: the Review screen and deck study queue a rating when the backend is unavailable
// The first render of a full screen (fonts, icons, Modal) can take several seconds while all
// suites load in parallel; the assertions themselves are quick.
jest.setTimeout(20_000);
// and send it, once, when the backend recovers. Both are the same study screen
// (components/study-session.tsx) over different card sources, sharing lib/offline's rateOrQueue.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-crypto", () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "http://api", supabaseUrl: "x", supabasePublishableKey: "x" } }));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: jest.fn(), signOut: jest.fn() } } }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), setParams: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "5" }),
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/reviews", () => ({
  ...jest.requireActual("@/lib/reviews"),
  submitReview: jest.fn(),
  getDueQueue: jest.fn(),
}));
jest.mock("@/lib/decks", () => ({ ...jest.requireActual("@/lib/decks"), getSession: jest.fn() }));
jest.mock("@/lib/speech", () => ({ speakLearning: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/components/voice-notice", () => ({ VoiceNotice: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";

import StudyAllScreen from "@/app/study";
import DeckStudyScreen from "@/app/decks/[id]/study";
import { ApiError } from "@/lib/api";
import { getSession } from "@/lib/decks";
import { pendingRatings, syncPending } from "@/lib/offline";
import { getDueQueue, submitReview } from "@/lib/reviews";

const submit = submitReview as jest.Mock;
const card = (id: number) => ({
  id,
  expression: `word${id}`,
  reading: `reading${id}`,
  meaning: `meaning${id}`,
  level: "N5",
  state: 2 as const,
  due: "2026-11-20T00:00:00Z",
  last_review: "2026-11-10T00:00:00Z",
});
const counts = { new: 0, learning: 0, review: 0, due_now: 0, due_today: 0, total: 2 };

beforeEach(async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem("lotl.study-intro-seen", "1"); // these tests are about the cards
  submit.mockReset();
  (getDueQueue as jest.Mock).mockResolvedValue({
    due_count: 2,
    new_per_day: 10,
    desired_retention: 0.9,
    next_due: null,
    cards: [card(1), card(2)],
  });
  (getSession as jest.Mock).mockResolvedValue({
    deck: { id: 5, name: "Course", counts },
    cards: [card(1), card(2)],
    new_left_today: 0,
  });
});

/** Let the screen's async load (sync, then fetch) settle inside act. */
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

async function recoverAndSync() {
  submit.mockResolvedValue({ card: card(1), next_due: "2026-11-25T00:00:00Z" });
  await act(async () => {
    expect(await syncPending()).toEqual({ sent: 1, remaining: 0 });
  });
  expect(await pendingRatings()).toEqual([]);
}

describe("FR-FSRS-05 backend unavailable then recovered", () => {
  test("test_FR_FSRS_05_study_all_due_queues_on_503_and_syncs_after_recovery", async () => {
    submit.mockRejectedValueOnce(new ApiError(503, "Service unavailable"));
    await render(<StudyAllScreen />);
    await flush();
    await fireEvent.press(screen.getByLabelText("Show answer"));
    await fireEvent.press(screen.getByLabelText(/^Good/));
    await flush();

    await waitFor(() => expect(screen.getByText(/ratings are saved on this device/)).toBeTruthy());
    const queued = await pendingRatings();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ cardId: 1, rating: 3 });
    expect(screen.getByText(/Card 2 of 2/)).toBeTruthy(); // the learner keeps going

    await recoverAndSync();
    expect(submit.mock.calls.map((c) => c[3].clientReviewId)).toEqual([
      queued[0].clientReviewId,
      queued[0].clientReviewId,
    ]);
  });

  test("test_FR_FSRS_05_deck_study_queues_on_503_and_syncs_after_recovery", async () => {
    submit.mockRejectedValueOnce(new ApiError(503, "Service unavailable"));
    await render(<DeckStudyScreen />);
    await flush();
    await fireEvent.press(screen.getByLabelText("Show answer"));
    await fireEvent.press(screen.getByLabelText(/^Good/));
    await flush();

    await waitFor(() => expect(screen.getByText(/ratings are saved on this device/)).toBeTruthy());
    const queued = await pendingRatings();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ cardId: 1, rating: 3 });
    expect(queued[0].clientReviewId).toBeTruthy();
    expect(screen.getByText(/Card 2 of 2/)).toBeTruthy();
    expect(screen.queryByText(/Request failed|Service unavailable/)).toBeNull(); // no error shown

    await recoverAndSync();
    expect(new Set(submit.mock.calls.map((c) => c[3].clientReviewId))).toEqual(new Set([queued[0].clientReviewId]));
  });

  test("test_FR_FSRS_05_deck_study_permanent_rejection_shows_an_error_and_is_not_queued", async () => {
    submit.mockRejectedValueOnce(new ApiError(404, "Not found."));
    await render(<DeckStudyScreen />);
    await flush();
    await fireEvent.press(screen.getByLabelText("Show answer"));
    await fireEvent.press(screen.getByLabelText(/^Good/));
    await flush();
    await waitFor(() => expect(screen.getByText("Not found.")).toBeTruthy());
    expect(await pendingRatings()).toEqual([]);
  });
});
