// FR-CHAT-12: the chats side drawer in Talk with Lotl.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(), errorMessage: (e: Error) => e.message }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { apiFetch } from "@/lib/api";

import { ChatsDrawer } from "../chats-drawer";

const api = apiFetch as jest.Mock;
const row = (id: number, title: string, mode = "chat") => ({
  id,
  mode,
  title,
  message_count: 3,
  updated_at: new Date().toISOString(),
});

beforeEach(() => jest.clearAllMocks());

describe("chats drawer", () => {
  test("test_FR_CHAT_12_drawer_lists_chats_and_opens_the_one_tapped_in_place", async () => {
    api.mockResolvedValue([row(5, "週末に映画を見ました。"), row(4, "おはよう", "voice")]);
    const onOpen = jest.fn();
    await render(<ChatsDrawer visible currentId={5} onClose={jest.fn()} onOpen={onOpen} onNew={jest.fn()} />);
    expect(await screen.findByText("週末に映画を見ました。")).toBeTruthy();
    expect(screen.getByText(/Speaking ·/)).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Open chat: おはよう"));
    });
    expect(onOpen).toHaveBeenCalledWith(4);
  });

  test("test_FR_CHAT_12_drawer_new_chat_and_close_buttons", async () => {
    api.mockResolvedValue([]);
    const onNew = jest.fn();
    const onClose = jest.fn();
    await render(<ChatsDrawer visible onClose={onClose} onOpen={jest.fn()} onNew={onNew} />);
    expect(await screen.findByTestId("no-saved-chats")).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByTestId("drawer-new-chat"));
    });
    expect(onNew).toHaveBeenCalled();
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Close your chats"));
    });
    expect(onClose).toHaveBeenCalled();
  });

  test("test_FR_CHAT_12_drawer_is_not_fetched_while_closed", async () => {
    await render(<ChatsDrawer visible={false} onClose={jest.fn()} onOpen={jest.fn()} onNew={jest.fn()} />);
    expect(api).not.toHaveBeenCalled();
  });
});
