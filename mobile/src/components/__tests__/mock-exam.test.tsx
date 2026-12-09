// Phase 6 (FR-CERT-01): the timed exam (one question at a time, navigator, countdown, automatic
// submission at zero) and the result with "Review the ones you missed".
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/cert", () => ({ addMissedCards: jest.fn() }));
jest.mock("expo-router", () => ({ router: { navigate: jest.fn(), push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/components/charts", () => ({ ScoreLineChart: () => null }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";

import { clockLabel, ExamRunner, MockResultView } from "../mock-exam";
import { addMissedCards, type CertAttempt } from "@/lib/cert";
import { loadRun } from "@/lib/mock-exam";

const attempt = (over: Partial<CertAttempt> = {}): CertAttempt => ({
  id: 5,
  level: "N5",
  score: null,
  max_score: null,
  started_at: "2026-12-09T00:00:00Z",
  submitted_at: null,
  exam: {
    id: "jlpt-n5",
    name: "JLPT N5",
    minutes: 1,
    sections: [
      { id: "vocabulary", name: "Vocabulary", questions: 2 },
      { id: "grammar", name: "Grammar", questions: 1 },
    ],
    pass_percent: 44,
    note: "Listening is not part of the mock test.",
  },
  questions: [
    { id: "v1", type: "vocab_meaning", section: "vocabulary", prompt: "What does 水 mean?", options: ["water", "fire", "tree", "rice"] },
    { id: "v2", type: "vocab_meaning", section: "vocabulary", prompt: "What does 火 mean?", options: ["water", "fire", "tree", "rice"] },
    { id: "g1", type: "grammar", section: "grammar", prompt: "わたしは学校（　）行きます。", options: ["に", "を", "で", "が"] },
  ],
  ...over,
});

const settle = () => act(async () => undefined);
const tick = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-12-09T09:00:00Z"));
  await AsyncStorage.clear();
  (addMissedCards as jest.Mock).mockReset();
  (router.navigate as jest.Mock).mockReset();
});
afterEach(() => jest.useRealTimers());

async function sit(onSubmit = jest.fn().mockResolvedValue(true), a = attempt()) {
  await render(<ExamRunner attempt={a} language="ja" onSubmit={onSubmit} />);
  await settle();
  return onSubmit;
}

describe("exam runner", () => {
  test("test_FR_CERT_01_shows_one_question_at_a_time_with_its_section_and_the_clock", async () => {
    await sit();
    expect(screen.getByText("What does 水 mean?")).toBeTruthy();
    expect(screen.queryByText("What does 火 mean?")).toBeNull();
    expect(screen.getByText(/Vocabulary: question 1 of 2/)).toBeTruthy();
    expect(screen.getByText("1:00")).toBeTruthy();
    expect(screen.getByLabelText("1 minute 0 seconds left")).toBeTruthy();
  });

  test("test_FR_CERT_01_next_and_previous_move_between_questions", async () => {
    await sit();
    await fireEvent.press(screen.getByLabelText("Next"));
    expect(screen.getByText("What does 火 mean?")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Next"));
    expect(screen.getByText(/Grammar: question 1 of 1/)).toBeTruthy();
    expect(screen.getByLabelText("Finish")).toBeTruthy(); // the last question offers Finish, not Next
    await fireEvent.press(screen.getByLabelText("Previous"));
    expect(screen.getByText("What does 火 mean?")).toBeTruthy();
  });

  test("test_FR_CERT_01_the_navigator_jumps_to_any_question_and_shows_what_is_answered", async () => {
    await sit();
    await fireEvent.press(screen.getByLabelText("water")); // answer question 1
    await fireEvent.press(screen.getByLabelText("Question 3, not answered"));
    expect(screen.getByText(/Grammar: question 1 of 1/)).toBeTruthy();
    expect(screen.getByLabelText("Question 1, answered")).toBeTruthy();
    expect(screen.getByLabelText("Question 3, current")).toBeTruthy();
    expect(screen.getByText("2 questions not answered yet.")).toBeTruthy();
  });

  test("test_FR_CERT_01_answers_and_the_start_time_are_kept_for_a_reload", async () => {
    await sit();
    await fireEvent.press(screen.getByLabelText("fire"));
    const saved = await loadRun(5);
    expect(saved?.answers).toEqual({ v1: 1 });
    expect(saved?.beganAt).toBe(new Date("2026-12-09T09:00:00Z").getTime());
  });

  test("test_FR_CERT_01_the_clock_counts_down_and_turns_urgent_in_the_last_minute", async () => {
    await sit(undefined, attempt({ exam: { ...attempt().exam, minutes: 2 } }));
    expect(screen.getByText("2:00")).toBeTruthy();
    await tick(30_000);
    expect(screen.getByText("1:30")).toBeTruthy();
    await tick(31_000);
    expect(screen.getByText("0:59")).toBeTruthy();
  });

  test("test_FR_CERT_01_a_reloaded_exam_keeps_its_clock", async () => {
    const begun = new Date("2026-12-09T09:00:00Z").getTime() - 20_000;
    await AsyncStorage.setItem("mock.run.v1.5", JSON.stringify({ beganAt: begun, answers: { v1: 0 } }));
    await sit();
    expect(screen.getByText("0:40")).toBeTruthy(); // 20 of the 60 seconds were used before the reload
    expect(screen.getByLabelText("Question 1, current")).toBeTruthy();
  });

  test("test_FR_CERT_01_time_running_out_submits_the_answers_once", async () => {
    const onSubmit = await sit();
    await fireEvent.press(screen.getByLabelText("water"));
    await tick(60_000);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ v1: 0 });
    await tick(5_000);
    expect(onSubmit).toHaveBeenCalledTimes(1); // not again
    expect(screen.getByText("Time's up")).toBeTruthy();
  });

  test("test_FR_CERT_01_no_answers_can_be_changed_after_time_is_up", async () => {
    const onSubmit = jest.fn().mockResolvedValue(false); // the server could not be reached
    await sit(onSubmit);
    await tick(60_000);
    await fireEvent.press(screen.getByLabelText("fire"));
    expect((await loadRun(5))?.answers).toEqual({}); // the late tap did not count
  });

  test("test_FR_CERT_01_a_failed_send_can_be_tried_again", async () => {
    const onSubmit = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await sit(onSubmit);
    await tick(60_000);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText("Send my answers"));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  test("test_FR_CERT_01_finishing_with_blanks_asks_first_then_submits", async () => {
    const onSubmit = await sit();
    await fireEvent.press(screen.getByLabelText("water"));
    await fireEvent.press(screen.getByLabelText("Finish the exam"));
    expect(screen.getByText(/2 questions are still blank/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Submit now"));
    expect(onSubmit).toHaveBeenCalledWith({ v1: 0 });
  });

  test("test_FR_CERT_01_finishing_with_every_question_answered_submits_straight_away", async () => {
    const onSubmit = await sit();
    await fireEvent.press(screen.getByLabelText("water"));
    await fireEvent.press(screen.getByLabelText("Next"));
    await fireEvent.press(screen.getByLabelText("fire"));
    await fireEvent.press(screen.getByLabelText("Next"));
    await fireEvent.press(screen.getByLabelText("に"));
    await fireEvent.press(screen.getByLabelText("Finish"));
    expect(onSubmit).toHaveBeenCalledWith({ v1: 0, v2: 1, g1: 0 });
  });

  test("test_FR_CERT_01_a_reading_question_shows_its_passage", async () => {
    const a = attempt({
      questions: [
        { id: "rd1", type: "reading", section: "reading", prompt: "Where did they eat?", passage: "駅のレストランで食べました。", options: ["a", "b", "c", "d"] },
      ],
      exam: { ...attempt().exam, sections: [{ id: "reading", name: "Reading", questions: 1 }] },
    });
    await sit(undefined, a);
    expect(screen.getByText("駅のレストランで食べました。")).toBeTruthy();
    expect(screen.getByText("Where did they eat?")).toBeTruthy();
  });

  test("test_FR_CERT_01_clock_label_is_spoken_in_words", () => {
    expect(clockLabel(185)).toBe("3 minutes 5 seconds left");
    expect(clockLabel(61)).toBe("1 minute 1 second left");
  });
});

describe("result", () => {
  const done = (over: Partial<CertAttempt> = {}): CertAttempt =>
    attempt({
      submitted_at: "2026-12-09T09:20:00Z",
      score: "2",
      max_score: "3",
      breakdown: [
        { id: "v1", type: "vocab_meaning", points: 1, given: 0, answer: 0, explain: "水 = water" },
        { id: "v2", type: "vocab_meaning", points: 0, given: 0, answer: 1, explain: "火 = fire" },
        { id: "g1", type: "grammar", points: 1, given: 0, answer: 0, explain: "に marks the destination." },
      ],
      result: {
        sections: [
          { id: "vocabulary", name: "Vocabulary", points: 1, max: 2, percent: 50 },
          { id: "grammar", name: "Grammar", points: 1, max: 1, percent: 100 },
        ],
        points: 2,
        max: 3,
        percent: 67,
        pass_percent: 44,
        passed: true,
      },
      ...over,
    });

  test("test_FR_CERT_01_result_shows_pass_and_the_score_of_each_section", async () => {
    await render(<MockResultView attempt={done()} history={[]} />);
    expect(screen.getByText("You passed")).toBeTruthy();
    expect(screen.getByLabelText("Vocabulary: 1 of 2")).toBeTruthy();
    expect(screen.getByLabelText("Grammar: 1 of 1")).toBeTruthy();
    expect(screen.getByText("2 / 3")).toBeTruthy();
    expect(screen.getAllByText("Missed").length).toBe(1);
  });

  test("test_FR_CERT_01_failing_says_not_yet", async () => {
    const failed = done({ result: { ...done().result!, percent: 30, passed: false } });
    await render(<MockResultView attempt={failed} history={[]} />);
    expect(screen.getByText("Not there yet")).toBeTruthy();
  });

  test("test_FR_CERT_01_review_the_ones_you_missed_saves_cards_once_and_links_to_review", async () => {
    (addMissedCards as jest.Mock).mockResolvedValue({ missed: 1, added: 1, already: 0 });
    await render(<MockResultView attempt={done()} history={[]} />);
    await fireEvent.press(screen.getByLabelText("Review the ones you missed"));
    expect(addMissedCards).toHaveBeenCalledWith(5);
    expect(await screen.findByText("1 new card added to your flashcards")).toBeTruthy();
    expect(screen.queryByLabelText("Review the ones you missed")).toBeNull(); // done: no second tap
    await fireEvent.press(screen.getByLabelText("Open Review"));
    expect(router.navigate).toHaveBeenCalledWith("/review");
  });

  test("test_FR_CERT_01_a_perfect_exam_has_nothing_to_review", async () => {
    const perfect = done({
      breakdown: done().breakdown!.map((b) => ({ ...b, points: 1 })),
    });
    await render(<MockResultView attempt={perfect} history={[]} />);
    expect(screen.queryByLabelText("Review the ones you missed")).toBeNull();
    expect(screen.getByText(/Nothing missed/)).toBeTruthy();
  });

  test("test_FR_CERT_01_an_exam_without_a_pass_mark_just_shows_the_score", async () => {
    const plain = done({ result: { ...done().result!, pass_percent: null, passed: null } });
    await render(<MockResultView attempt={plain} history={[]} />);
    expect(screen.getByText("Your result")).toBeTruthy();
    expect(screen.queryByText(/Pass mark/)).toBeNull();
  });
});
