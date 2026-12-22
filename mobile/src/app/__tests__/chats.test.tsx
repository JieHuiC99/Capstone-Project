// FR-CHAT-12: the saved-chats list.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Stack: { Screen: () => null },
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { router } from "expo-router";

import { apiFetch } from "@/lib/api";
import { takeOpenChatRequest } from "@/lib/saved-chats";

import SavedChatsScreen from "../chats";

const api = apiFetch as jest.Mock;
const row = (id: number, title: string, mode = "chat") => ({
  id,
  mode,
  title,
  message_count: 3,
  updated_at: new Date().toISOString(),
});

beforeEach(() => jest.clearAllMocks());

describe("Your chats", () => {
  test("test_FR_CHAT_12_lists_earlier_chats_and_opens_the_one_tapped", async () => {
    api.mockResolvedValue([row(5, "週末に映画を見ました。"), row(4, "おはよう", "voice")]);
    await render(<SavedChatsScreen />);
    expect(await screen.findByText("週末に映画を見ました。")).toBeTruthy();
    expect(screen.getByText(/Speaking · 3 messages/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/api/conversations/?talks=1");

    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Open chat: 週末に映画を見ました。"));
    });
    expect(takeOpenChatRequest()).toBe(5); // the Talk screen underneath opens it
    expect(router.back).toHaveBeenCalled();
  });

  test("test_FR_CHAT_12_opens_the_chat_when_the_list_was_reloaded", async () => {
    (router.canGoBack as jest.Mock).mockReturnValueOnce(false);
    api.mockResolvedValue([row(5, "週末に映画を見ました。")]);
    await render(<SavedChatsScreen />);
    await act(async () => {
      await fireEvent.press(await screen.findByLabelText("Open chat: 週末に映画を見ました。"));
    });
    expect(takeOpenChatRequest()).toBe(5);
    expect(router.replace).toHaveBeenCalledWith("/chat");
    expect(router.back).not.toHaveBeenCalled();
  });

  test("test_FR_CHAT_12_no_chats_yet_says_so", async () => {
    api.mockResolvedValue([]);
    await render(<SavedChatsScreen />);
    expect(await screen.findByTestId("no-saved-chats")).toBeTruthy();
  });
});
