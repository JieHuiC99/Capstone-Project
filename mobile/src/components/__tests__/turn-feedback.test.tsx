// FR-CHAT-09, FR-FSRS-06: the feedback card under a learner message.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { TurnFeedback } from "@/components/turn-feedback";
import type { LearnerMessage } from "@/lib/chat";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/speech", () => ({ speakLearning: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));

const message: LearnerMessage = {
  role: "user",
  text: "日本語は難しいでした。",
  created_at: "2026-12-04T00:00:00Z",
  checked_by: "rules+ai",
  feedback: [
    {
      rule: "IADJ_PAST",
      category: "adjective",
      severity: "error",
      span: "難しいでした",
      fix: "難しかったです",
      explain: "Past of an i-adjective.",
      source: "rule",
      start: 4,
      end: 10,
    },
  ],
  natural: "日本語は難しかったです。",
  mistake_cards: 1,
  words: [{ surface: "日本語", level: "N5", label: "N5" }],
};

describe("FR_CHAT_09 turn feedback card", () => {
  test("the newest message opens with every part shown", async () => {
    await render(<TurnFeedback message={message} latest />);
    expect(screen.getByText("1 grammar fix · a more natural way · 1 card added")).toBeTruthy();
    expect(screen.getByText("Past of an i-adjective.")).toBeTruthy();
    expect(screen.getByText("日本語は難しかったです。")).toBeTruthy();
    expect(screen.getByText("1 review card added")).toBeTruthy();
    expect(screen.getByText("日本語")).toBeTruthy();
  });

  test("older messages stay collapsed until tapped", async () => {
    await render(<TurnFeedback message={message} latest={false} />);
    expect(screen.queryByText("日本語は難しかったです。")).toBeNull();
    const summary = screen.getByRole("button", { name: /Feedback:/ });
    expect(summary.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    await fireEvent.press(summary);
    expect(screen.getByText("日本語は難しかったです。")).toBeTruthy();
  });

  test("FR_FSRS_06 the card chip opens the learner's mistake cards", async () => {
    await render(<TurnFeedback message={message} latest />);
    await fireEvent.press(screen.getByRole("button", { name: /review card added/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/cards", params: { tag: "mistake" } });
  });

  test("FR_CHAT_02 rules-only check says so instead of claiming no issues", async () => {
    await render(
      <TurnFeedback message={{ ...message, feedback: [], natural: undefined, mistake_cards: undefined, words: [], checked_by: "rules" }} latest={false} />,
    );
    expect(screen.getByText("No rule-based issues")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Feedback:/ }));
    expect(screen.getByText(/the AI check was busy/)).toBeTruthy();
  });
});
