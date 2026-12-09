// Phase 6 (FR-FSRS-14): Review opens on a picker of the course deck and the learner's own decks.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = require("react-native");
    return <Text testID="redirect">{href}</Text>;
  },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/decks", () => ({ ...jest.requireActual("@/lib/decks"), listDecks: jest.fn() }));
jest.mock("@/lib/offline", () => ({ syncPending: jest.fn().mockResolvedValue({ sent: 0, remaining: 0 }), cacheQueue: jest.fn() }));
jest.mock("@/lib/reviews", () => ({ getDueQueue: jest.fn() }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { router } from "expo-router";

import ReviewScreen from "@/app/(tabs)/review";
import { listDecks, type Deck } from "@/lib/decks";
import { getDueQueue } from "@/lib/reviews";

const deck = (id: number, name: string, due: number, over: Partial<Deck> = {}): Deck => ({
  id,
  name,
  description: "",
  builtin: id === 0,
  language: "ja",
  counts: { total: 30, new: 5, learning: 1, review: 24, due_now: due, due_today: due, studied_today: 3, learned: 12, progress: 0.4 },
  ...over,
});

const open = async () => {
  await render(<ReviewScreen />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  (listDecks as jest.Mock).mockResolvedValue([deck(0, "JLPT N5", 12), deck(7, "Food and drink", 3)]);
  // The due queue also counts the new cards of today, so it is larger than the decks' due counts.
  (getDueQueue as jest.Mock).mockResolvedValue({ due_count: 20, cards: [] });
});

describe("the deck picker", () => {
  test("test_FR_FSRS_14_shows_the_course_deck_and_own_decks_with_their_due_counts", async () => {
    await open();
    expect(screen.getByLabelText("JLPT N5: 30 cards, 12 due, 5 new")).toBeTruthy();
    expect(screen.getByLabelText("Food and drink: 30 cards, 3 due, 5 new")).toBeTruthy();
    expect(screen.getByText("20 cards due")).toBeTruthy(); // what "Study all due" serves, as on Home
  });

  test("test_FR_FSRS_14_without_the_queue_the_decks_own_due_counts_stand_in", async () => {
    (getDueQueue as jest.Mock).mockRejectedValue(new Error("offline"));
    await open();
    expect(screen.getByText("15 cards due")).toBeTruthy(); // 12 + 3
  });

  test("test_FR_FSRS_14_study_all_due_opens_the_one_study_screen", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Study all due"));
    expect(router.push).toHaveBeenCalledWith("/study");
  });

  test("test_FR_FSRS_16_each_deck_has_its_own_study_button", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Study Food and drink"));
    expect(router.push).toHaveBeenCalledWith("/decks/7/study");
    await fireEvent.press(screen.getByLabelText("Study JLPT N5"));
    expect(router.push).toHaveBeenCalledWith("/decks/0/study"); // the course deck is deck 0
  });

  test("test_FR_FSRS_14_tapping_a_deck_opens_its_page", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Food and drink: 30 cards, 3 due, 5 new"));
    expect(router.push).toHaveBeenCalledWith("/decks/7");
  });

  test("test_FR_FSRS_14_nothing_due_offers_custom_study_instead_of_an_empty_queue", async () => {
    (listDecks as jest.Mock).mockResolvedValue([deck(0, "JLPT N5", 0)]);
    (getDueQueue as jest.Mock).mockResolvedValue({ due_count: 0, cards: [] });
    await open();
    expect(screen.getByText("All caught up")).toBeTruthy();
    expect(screen.queryByLabelText("Study all due")).toBeNull();
    await fireEvent.press(screen.getAllByLabelText("Custom study")[0]);
    expect(router.push).toHaveBeenCalledWith("/custom-study");
  });

  test("test_FR_FSRS_14_one_card_is_not_plural", async () => {
    (getDueQueue as jest.Mock).mockResolvedValue({ due_count: 1, cards: [] });
    await open();
    expect(screen.getByText("1 card due")).toBeTruthy();
  });

  test("test_FR_FSRS_05_when_decks_cannot_load_the_cards_on_the_device_can_still_be_studied", async () => {
    (listDecks as jest.Mock).mockRejectedValue(new Error("Cannot reach the server"));
    await open();
    expect(screen.getByText("Cannot reach the server")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Study the cards saved on this device"));
    expect(router.push).toHaveBeenCalledWith("/study");
  });

  test("test_FR_FSRS_11_old_custom_study_links_are_forwarded_to_the_study_screen", async () => {
    mockParams = { custom: "tag", tag: "mistake" };
    await render(<ReviewScreen />);
    expect(screen.getByTestId("redirect").props.children).toBe("/study?custom=tag&tag=mistake");
    expect(listDecks).not.toHaveBeenCalled();
  });
});
