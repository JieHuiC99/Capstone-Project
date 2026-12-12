import { fireEvent, render, screen } from "@testing-library/react-native";

import { FlipCard } from "@/components/flip-card";
import type { ReviewCard } from "@/lib/reviews";
import { speakLearning } from "@/lib/speech";

jest.mock("@/lib/speech", () => ({ speakLearning: jest.fn(() => Promise.resolve(true)) }));

const card = {
  id: 1,
  expression: "今",
  reading: "いま",
  meaning: "now",
  level: "N5",
  example: "私は今暇です。",
  example_en: "I'm free now.",
} as unknown as ReviewCard;

describe("FR-FSRS flashcard audio", () => {
  beforeEach(() => jest.clearAllMocks());

  test("a revealed card still speaks the word and the example", async () => {
    const onReveal = jest.fn();
    await render(<FlipCard card={card} revealed onReveal={onReveal} />);
    await fireEvent.press(screen.getByLabelText("Listen"));
    expect(speakLearning).toHaveBeenCalledWith("今");
    await fireEvent.press(screen.getByLabelText(/Tap to listen/));
    expect(speakLearning).toHaveBeenCalledWith("私は今暇です。");
    expect(onReveal).not.toHaveBeenCalled();
  });

  test("tapping the hidden card reveals it", async () => {
    const onReveal = jest.fn();
    await render(<FlipCard card={card} revealed={false} onReveal={onReveal} />);
    await fireEvent.press(screen.getByText("Tap to reveal"));
    expect(onReveal).toHaveBeenCalled();
  });
});
