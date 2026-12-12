import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { canHold, holdOutcome, MIN_HOLD_MS, orbSize, releaseAction, VoiceCall } from "@/components/voice-call";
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
const mockToggle = jest.fn(() => Promise.resolve());
jest.mock("@/hooks/use-voice-recorder", () => ({
  useVoiceRecorder: () => ({ toggle: mockToggle, isRecording: false, isBusy: false, seconds: 0, level: 0, error: null }),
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

describe("FR-VOICE-07 talking with Lotl by voice, push-to-talk", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_FR_VOICE_07_a_released_hold_is_sent_only_with_speech_and_long_enough", () => {
    expect(holdOutcome(MIN_HOLD_MS - 1, true)).toBe("too-short");
    expect(holdOutcome(2000, false)).toBe("silent");
    expect(holdOutcome(2000, true)).toBe("send");
    // Holding works on the learner's turn and cuts Lotl off; not while it thinks.
    expect(canHold("turn")).toBe(true);
    expect(canHold("lotl")).toBe(true);
    expect(canHold("thinking")).toBe(false);
    expect(canHold("ready")).toBe(false);
  });

  test("test_FR_VOICE_07_the_microphone_never_opens_by_itself", async () => {
    (speakLearning as jest.Mock).mockImplementationOnce((_text: string, onDone: () => void) => {
      onDone(); // Lotl finishes speaking at once
      return Promise.resolve(true);
    });
    await render(<VoiceCall conversation={conversation} onChange={jest.fn()} />);
    fireEvent.press(screen.getByText("Start talking"));
    await waitFor(() => expect(screen.getByText("Your turn: hold the button (or tap it) and speak")).toBeTruthy());
    expect(mockToggle).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText("Hold to speak"), "pressIn");
    await waitFor(() => expect(mockToggle).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Listening… release to send")).toBeTruthy();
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

describe("FR-VOICE-07 the call fits laptop screens", () => {
  test("the orb shrinks on short windows and is capped on tall ones", () => {
    expect(orbSize(600)).toBe(90);
    expect(orbSize(768)).toBe(108);
    expect(orbSize(1080)).toBe(150);
    expect(orbSize(1600)).toBe(150);
  });
});

describe("FR-VOICE-07 talking on phones", () => {
  test("a long hold sends on release; a quick tap or a release before the microphone opened keeps listening", () => {
    expect(releaseAction(1200, true)).toBe("send");
    expect(releaseAction(200, true)).toBe("tap-mode");
    expect(releaseAction(1200, false)).toBe("tap-mode"); // the permission prompt took the touch
  });
});
