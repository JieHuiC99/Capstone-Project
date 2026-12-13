jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@/lib/speech", () => ({ speakLearning: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@/lib/chat", () => ({ suggestReplies: jest.fn() }));

import { StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { ReplySuggestions, suggestionReading } from "@/components/reply-suggestions";
import { suggestReplies, type Conversation } from "@/lib/chat";
import { speakLearning } from "@/lib/speech";

const conversation = {
  id: 7,
  transcript: [{ role: "assistant", text: "何が好きですか。" }],
} as unknown as Conversation;

describe("FR-VOICE-07 guided conversation (14 Dec)", () => {
  test("shows easy replies with meaning and reading; a tap plays it and fills the box", async () => {
    (suggestReplies as jest.Mock).mockResolvedValue({
      replies: [{ text: "猫が好きです。", meaning: "I like cats.", tokens: [{ surface: "猫", romanized: "neko" }, { surface: "が", romanized: "ga" }, { surface: "好き", romanized: "suki" }, { surface: "です", romanized: "desu" }] }],
    });
    const pick = jest.fn();
    await render(<ReplySuggestions conversation={conversation} showReading onPick={pick} />);
    expect(await screen.findByText("猫が好きです。")).toBeTruthy();
    expect(screen.getByText("I like cats.")).toBeTruthy();
    await fireEvent.press(screen.getByText("猫が好きです。"));
    expect(speakLearning).toHaveBeenCalledWith("猫が好きです。");
    expect(pick).toHaveBeenCalledWith("猫が好きです。");
  });

  test("the box sits centred in its parent, not stretched to the left edge", async () => {
    (suggestReplies as jest.Mock).mockResolvedValue({ replies: [] });
    await render(<ReplySuggestions conversation={conversation} showReading={false} />);
    const style = StyleSheet.flatten(screen.getByTestId("reply-suggestions").props.style);
    expect(style.alignSelf).toBe("center");
    expect(style.maxWidth).toBe(560);
  });

  test("nothing is asked while it is the learner's turn to have spoken last", async () => {
    (suggestReplies as jest.Mock).mockClear();
    const mine = { ...conversation, transcript: [{ role: "user", text: "はい" }] } as unknown as Conversation;
    await render(<ReplySuggestions conversation={mine} showReading={false} />);
    expect(suggestReplies).not.toHaveBeenCalled();
    expect(suggestionReading({ text: "你好", meaning: "hi", tokens: [{ surface: "你好", reading: "nǐ hǎo" }] as never })).toBe("nǐ hǎo");
  });
});
