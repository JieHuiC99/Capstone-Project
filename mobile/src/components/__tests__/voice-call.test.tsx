import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { NO_SPEECH_MS, SILENCE_MS, turnDecision, VoiceCall } from "@/components/voice-call";
import type { Conversation } from "@/lib/chat";
import { speakLearning } from "@/lib/speech";

jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message, isTimeout: () => false }));
jest.mock("@/lib/chat", () => ({
  getConversation: jest.fn(),
  hasTurn: jest.fn(() => false),
  newTurnId: () => "t1",
}));
jest.mock("@/lib/speech", () => ({
  speakLearning: jest.fn(() => Promise.resolve(true)),
  stopSpeaking: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/voice", () => ({ speakTurn: jest.fn() }));
jest.mock("@/hooks/use-voice-recorder", () => ({
  useVoiceRecorder: () => ({ toggle: jest.fn(), isRecording: false, isBusy: false, seconds: 0, level: 0, error: null }),
}));

const conversation: Conversation = {
  id: 7,
  mode: "voice",
  scenario: null,
  state: "",
  completed_at: null,
  transcript: [
    {
      role: "assistant",
      text: "こんにちは。きのう なにを しましたか。",
      translation: "Hello. What did you do yesterday?",
      model: "authored",
      latency_ms: 0,
      filter: "authored",
      created_at: "2026-12-08T00:00:00Z",
    },
  ],
  created_at: "",
  updated_at: "",
};

describe("FR-VOICE-07 speaking practice as a hands-free voice call", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_FR_VOICE_07_a_pause_after_speech_ends_the_turn", () => {
    const start = 0;
    expect(turnDecision(start + 500, start, null)).toBe("wait"); // not spoken yet
    expect(turnDecision(start + 3000, start, 2000)).toBe("wait"); // still within the pause
    expect(turnDecision(start + 2000 + SILENCE_MS, start, 2000)).toBe("send");
    expect(turnDecision(start + NO_SPEECH_MS, start, null)).toBe("pause"); // nothing said
  });

  test("test_FR_VOICE_07_the_call_shows_lotls_line_and_starts_by_speaking_it", async () => {
    await render(<VoiceCall conversation={conversation} onChange={jest.fn()} />);
    expect(screen.getByText("Hello. What did you do yesterday?")).toBeTruthy();
    fireEvent.press(screen.getByText("Start talking"));
    await waitFor(() =>
      expect(speakLearning).toHaveBeenCalledWith("こんにちは。きのう なにを しましたか。", expect.any(Function)),
    );
    expect(screen.getByText("Lotl is speaking…")).toBeTruthy();
    expect(screen.getByText("Pause")).toBeTruthy();
  });
});
