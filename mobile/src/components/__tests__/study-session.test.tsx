// Phase 6 (FR-FSRS-01/16): the one flashcard study screen, whichever source feeds it.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid-1" }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/deck-tools", () => ({ customStudy: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock("@/lib/offline", () => ({
  ...jest.requireActual("@/lib/offline"),
  rateOrQueue: jest.fn(),
  syncPending: jest.fn().mockResolvedValue({ sent: 0, remaining: 0 }),
}));
jest.mock("@/lib/speech", () => ({ speakLearning: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/components/voice-notice", () => ({ VoiceNotice: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";

import { StudySession } from "../study-session";
import { rateOrQueue } from "@/lib/offline";
import type { StudyBatch, StudySource } from "@/lib/study-sources";

const rate = rateOrQueue as jest.Mock;

const card = (id: number, over = {}) => ({
  id,
  expression: `word${id}`,
  reading: `reading${id}`,
  meaning: `meaning${id}`,
  level: "N5",
  state: 2 as const,
  due: "2026-12-01T00:00:00Z",
  last_review: "2026-11-01T00:00:00Z",
  // When each rating would bring the card back, counted from now: 1 minute, 6 minutes, 1 and 5 days.
  preview: {
    "1": new Date(Date.now() + 60_000).toISOString(),
    "2": new Date(Date.now() + 6 * 60_000).toISOString(),
    "3": new Date(Date.now() + 24 * 3_600_000).toISOString(),
    "4": new Date(Date.now() + 5 * 24 * 3_600_000).toISOString(),
  },
  ...over,
});
const sent = (c: ReturnType<typeof card>, over = {}) => ({
  status: "sent" as const,
  result: { card: { ...c, state: 2 as const }, next_due: "2026-12-10T09:00:00Z", ...over },
});
const counts = { total: 20, new: 0, learning: 0, review: 20, due_now: 0, due_today: 0, studied_today: 5, learned: 10, progress: 0.5 };

function source(batches: StudyBatch[]): StudySource & { load: jest.Mock } {
  const queue = [...batches];
  return { id: "test", load: jest.fn(async () => queue.shift() ?? queue.at(-1) ?? { cards: [] }) } as never;
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

async function open(s: StudySource, back = jest.fn()) {
  await render(<StudySession source={s} backLabel="Back to my decks" onBack={back} />);
  await flush();
  return back;
}
const reveal = () => fireEvent.press(screen.getByLabelText("Show answer"));
const press = async (name: string | RegExp) => {
  await act(async () => {
    await fireEvent.press(screen.getByLabelText(name));
  });
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem("lotl.study-intro-seen", "1"); // most tests are about the cards
});

describe("how flashcards work (15 Dec)", () => {
  test("test_FR_FSRS_18_the_first_session_starts_with_how_it_works_and_only_once", async () => {
    await AsyncStorage.removeItem("lotl.study-intro-seen");
    await open(source([{ cards: [card(1)] }]));
    expect(screen.getByText("How flashcards work")).toBeTruthy();
    expect(screen.getByText("Why do cards repeat?")).toBeTruthy();
    for (const label of ["Again", "Hard", "Good", "Easy"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Show answer")).toBeNull(); // not yet: read first

    await act(async () => {
      await fireEvent.press(screen.getByText("Got it, start studying"));
    });
    expect(screen.getByLabelText("Show answer")).toBeTruthy();
    expect(await AsyncStorage.getItem("lotl.study-intro-seen")).toBe("1");
  });

  test("test_FR_FSRS_18_the_explanation_can_be_opened_again_during_a_session", async () => {
    await open(source([{ cards: [card(1)] }]));
    expect(screen.queryByText("How flashcards work")).toBeNull();
    await act(async () => {
      await fireEvent.press(screen.getByTestId("study-how-it-works"));
    });
    expect(screen.getByText("How flashcards work")).toBeTruthy();
  });
});

describe("a session", () => {
  test("test_FR_FSRS_16_progress_counts_completed_and_left", async () => {
    rate.mockResolvedValue(sent(card(1)));
    await open(source([{ cards: [card(1), card(2)] }, { cards: [card(2)] }]));
    expect(screen.getByText("0 / 2 completed")).toBeTruthy();
    expect(screen.getByText(/Card 1 of 2/)).toBeTruthy();
    await reveal();
    await press(/^Good/);
    expect(screen.getByText("1 / 2 completed")).toBeTruthy();
    expect(screen.getByText(/1 left · 50%/)).toBeTruthy();
  });

  test("test_FR_FSRS_08_every_rating_shows_when_the_card_comes_back", async () => {
    await open(source([{ cards: [card(1)] }]));
    await reveal();
    expect(screen.getByLabelText("Again, next in 1m")).toBeTruthy();
    expect(screen.getByLabelText("Hard, next in 6m")).toBeTruthy();
    expect(screen.getByLabelText("Good, next in 1d")).toBeTruthy();
    expect(screen.getByLabelText("Easy, next in 5d")).toBeTruthy();
  });

  test("test_FR_FSRS_02_the_rating_is_sent_with_the_cards_id_and_the_answer_cannot_be_rated_before_it_is_shown", async () => {
    rate.mockResolvedValue(sent(card(1)));
    await open(source([{ cards: [card(1), card(2)] }]));
    expect(screen.queryByLabelText(/^Good/)).toBeNull();
    await reveal();
    await press(/^Easy/);
    expect(rate).toHaveBeenCalledTimes(1);
    expect(rate.mock.calls[0][0]).toMatchObject({ cardId: 1, rating: 4 });
  });

  test("test_FR_FSRS_01_a_learning_card_rated_again_comes_back_in_the_same_session", async () => {
    const learning = card(1, { state: 1, due: new Date(Date.now() + 60_000).toISOString() });
    rate.mockResolvedValueOnce(sent(learning as never, { card: learning })).mockResolvedValue(sent(card(2)));
    await open(source([{ cards: [card(1, { state: 1 }), card(2)] }, { cards: [] }]));
    await reveal();
    await press(/^Again/);
    expect(screen.getByText("0 / 2 completed")).toBeTruthy(); // not completed: it is still to come
    expect(screen.getByText(/2 left/)).toBeTruthy();
  });

  test("test_FR_FSRS_10_a_leech_is_announced", async () => {
    rate.mockResolvedValue(sent(card(1), { leech: true }));
    await open(source([{ cards: [card(1), card(2)] }]));
    await reveal();
    await press(/^Again/);
    expect(screen.getByText(/moved to Stuck cards/)).toBeTruthy();
  });

  test("test_FR_FSRS_05_a_queued_rating_says_so_and_the_learner_carries_on", async () => {
    rate.mockResolvedValue({ status: "queued" });
    await open(source([{ cards: [card(1), card(2)] }]));
    await reveal();
    await press(/^Good/);
    expect(screen.getByText(/ratings are saved on this device/)).toBeTruthy();
    expect(screen.getByText(/Card 2 of 2/)).toBeTruthy();
  });

  test("test_FR_FSRS_11_custom_study_shows_its_banner_and_a_way_back_to_the_due_cards", async () => {
    await open(source([{ cards: [card(1)], banner: "Custom study: these reviews still update FSRS normally." }]));
    expect(screen.getByText(/Custom study: these reviews/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Due cards"));
    expect(router.replace).toHaveBeenCalledWith("/study");
  });
});

describe("the ending", () => {
  test("test_FR_FSRS_01_finishing_the_due_queue_says_session_complete_and_offers_a_way_on", async () => {
    rate.mockResolvedValue(sent(card(1)));
    const back = await open(source([{ cards: [card(1)] }, { cards: [] }]));
    await reveal();
    await press(/^Good/);
    expect(screen.getByText("Session complete!")).toBeTruthy();
    expect(screen.getByLabelText("Custom study")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Back to my decks"));
    expect(back).toHaveBeenCalled();
  });

  test("test_FR_FSRS_16_more_cards_waiting_offers_to_continue_and_starts_again", async () => {
    rate.mockResolvedValue(sent(card(1)));
    const s = source([{ cards: [card(1)] }, { cards: [card(2)] }, { cards: [card(2)] }]);
    await open(s);
    await reveal();
    await press(/^Good/);
    expect(screen.getByText("Session finished")).toBeTruthy();
    await press("Continue studying");
    await flush();
    expect(s.load).toHaveBeenCalledTimes(3); // start, the look-ahead at the end, then the restart
    expect(screen.getAllByText("word2").length).toBeGreaterThan(0);
  });

  test("test_FR_FSRS_16_a_deck_with_nothing_left_says_done_for_today_with_the_summary", async () => {
    rate.mockResolvedValue(sent(card(1)));
    const deck = { name: "Food", counts: { ...counts, due_today: 2 }, newLeftToday: 0 };
    await open(source([{ cards: [card(1)], deck }, { cards: [], deck }]));
    await reveal();
    await press(/^Good/);
    expect(screen.getByText("Nothing more due today")).toBeTruthy();
    expect(screen.getByText(/2 cards come back later today/)).toBeTruthy();
    expect(screen.getByText("Reviewed")).toBeTruthy();
    expect(screen.getByText(/Left in this deck: 0 due now, 0 new, 2 due later today/)).toBeTruthy();
    expect(screen.queryByLabelText("Custom study")).toBeNull(); // deck sessions do not offer it
  });

  test("test_FR_FSRS_16_a_fully_learnt_deck_is_celebrated", async () => {
    const deck = { name: "Food", counts: { ...counts, learned: 20 }, newLeftToday: 0 };
    await open(source([{ cards: [], deck }]));
    expect(screen.getByText("Every card in this deck is learnt")).toBeTruthy();
  });

  test("test_FR_FSRS_01_nothing_due_at_the_start_can_check_again", async () => {
    const s = source([{ cards: [] }, { cards: [card(3)] }]);
    await open(s);
    expect(screen.getByText("Nothing due right now")).toBeTruthy();
    expect(screen.queryByText("Reviewed")).toBeNull(); // nothing was done, so no summary tiles
    await press("Check for more cards");
    await flush();
    expect(screen.getAllByText("word3").length).toBeGreaterThan(0);
  });

  test("test_FR_FSRS_05_a_load_that_fails_can_be_retried", async () => {
    const load = jest.fn().mockRejectedValueOnce(new Error("The server took too long")).mockResolvedValue({ cards: [card(1)] });
    await open({ id: "x", load });
    expect(screen.getByText("The server took too long")).toBeTruthy();
    await press("Try again");
    await flush();
    expect(screen.getAllByText("word1").length).toBeGreaterThan(0);
  });
});
