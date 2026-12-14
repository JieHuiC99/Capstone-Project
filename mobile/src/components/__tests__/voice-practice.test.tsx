import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import type { Conversation } from "@/lib/chat";
import { sendMessage } from "@/lib/chat";
import { speakLearning, stopSpeaking } from "@/lib/speech";

const mockToggle = jest.fn(() => Promise.resolve());

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message, isTimeout: () => false }));
jest.mock("@/lib/chat", () => ({
  addWord: jest.fn(),
  getConversation: jest.fn(),
  hasTurn: jest.fn(() => false),
  newTurnId: () => "t1",
  reportMessage: jest.fn(),
  sendMessage: jest.fn(),
}));
jest.mock("@/lib/speech", () => ({
  LANGUAGE_NAMES: { ko: "Korean" },
  speakLearning: jest.fn(() => Promise.resolve(true)),
  stopSpeaking: jest.fn(() => Promise.resolve()),
  currentLearningLanguage: () => "ko",
  LOCALES: { ko: "ko-KR" },
  voiceStatus: jest.fn(() => Promise.resolve("ok")),
  resetVoiceCache: jest.fn(),
  speakIn: jest.fn(),
}));
jest.mock("@/lib/features", () => ({
  useFeatures: () => ({ speech_input: true, server_speech: false }),
  canSpeak: () => true,
}));
jest.mock("@/lib/voice", () => ({ replyAudioPath: jest.fn(), reportTiming: jest.fn(), speakTurn: jest.fn() }));
jest.mock("@/hooks/use-api-audio", () => ({ useApiAudio: () => ({ play: jest.fn() }) }));
jest.mock("@/hooks/use-voice-recorder", () => ({
  useVoiceRecorder: () => ({ toggle: mockToggle, isRecording: false, isBusy: false, seconds: 0, level: 0, error: null }),
}));
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ profile: { target_language: "ko", show_furigana: false } }),
}));

const opener = {
  role: "assistant" as const,
  text: "안녕하세요! 오늘 뭐 했어요?",
  translation: "Hello! What did you do today?",
  model: "authored",
  latency_ms: 0,
  filter: "authored",
  created_at: "2026-12-05T00:00:00Z",
};
const conversation: Conversation = {
  id: 5,
  mode: "voice",
  scenario: null,
  state: "",
  completed_at: null,
  transcript: [opener],
  created_at: "",
  updated_at: "",
};

describe("FR-VOICE-07 speaking practice is a spoken conversation", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_FR_VOICE_07_lotl_says_its_question_aloud_when_practice_opens", async () => {
    await render(<ConversationView conversation={conversation} onChange={jest.fn()} voiceFirst />);
    await waitFor(() => expect(speakLearning).toHaveBeenCalledWith(opener.text));
    expect(screen.getByText(opener.translation)).toBeTruthy();
    expect(screen.getByText("Tap to speak")).toBeTruthy(); // the large microphone
    expect(screen.queryByLabelText("Message")).toBeNull();
  });

  test("test_FR_VOICE_07_tapping_the_mic_stops_lotl_and_records", async () => {
    await render(<ConversationView conversation={conversation} onChange={jest.fn()} voiceFirst />);
    await fireEvent.press(screen.getByLabelText("Start recording"));
    expect(stopSpeaking).toHaveBeenCalled();
    expect(mockToggle).toHaveBeenCalled();
  });

  test("test_FR_VOICE_07_typed_answer_gets_a_spoken_reply", async () => {
    const reply = { ...opener, text: "좋아요!", translation: undefined, model: "m" };
    (sendMessage as jest.Mock).mockResolvedValue({
      conversation: { ...conversation, transcript: [opener, reply] },
      messages: [{ role: "user", text: "공부했어요.", feedback: [], created_at: "" }, reply],
    });
    await render(<ConversationView conversation={conversation} onChange={jest.fn()} voiceFirst />);
    await fireEvent.press(screen.getByText("Type instead"));
    await fireEvent.changeText(screen.getByLabelText("Message"), "공부했어요.");
    await fireEvent.press(screen.getByLabelText("Send"));
    await waitFor(() => expect(speakLearning).toHaveBeenCalledWith("좋아요!"));
  });

  test("test_FR_CHAT_01_free_chat_keeps_the_text_box_and_stays_quiet", async () => {
    await render(<ConversationView conversation={{ ...conversation, mode: "chat" }} onChange={jest.fn()} />);
    expect(screen.getByLabelText("Message")).toBeTruthy();
    expect(speakLearning).not.toHaveBeenCalled();
  });

  describe("Enter key (16 Dec)", () => {
    const original = Platform.OS;
    afterEach(() => {
      Platform.OS = original;
    });
    const reply = {
      conversation: { ...conversation, mode: "chat" as const },
      reply: { text: "좋아요!" },
    };

    test("test_FR_CHAT_14_enter_sends_on_the_web_and_shift_enter_does_not", async () => {
      Platform.OS = "web";
      (sendMessage as jest.Mock).mockResolvedValue(reply);
      await render(<ConversationView conversation={{ ...conversation, mode: "chat" }} onChange={jest.fn()} />);
      const box = screen.getByLabelText("Message");
      await fireEvent.changeText(box, "공부했어요.");

      const preventDefault = jest.fn();
      await fireEvent(box, "keyPress", { nativeEvent: { key: "Enter", shiftKey: true }, preventDefault });
      expect(sendMessage).not.toHaveBeenCalled();

      await fireEvent(box, "keyPress", { nativeEvent: { key: "Enter", shiftKey: false }, preventDefault });
      expect(preventDefault).toHaveBeenCalled();
      await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    });

    test("test_FR_CHAT_14_enter_on_an_empty_box_sends_nothing", async () => {
      Platform.OS = "web";
      await render(<ConversationView conversation={{ ...conversation, mode: "chat" }} onChange={jest.fn()} />);
      await fireEvent(screen.getByLabelText("Message"), "keyPress", {
        nativeEvent: { key: "Enter", shiftKey: false },
        preventDefault: jest.fn(),
      });
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });
});
