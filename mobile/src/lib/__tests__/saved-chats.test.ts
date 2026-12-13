jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import { requestOpenChat, savedWhen, takeOpenChatRequest } from "../saved-chats";

describe("FR-CHAT-12 saved chats", () => {
  test("test_FR_CHAT_12_a_picked_chat_is_handed_over_once", () => {
    expect(takeOpenChatRequest()).toBeNull();
    requestOpenChat(7);
    expect(takeOpenChatRequest()).toBe(7);
    expect(takeOpenChatRequest()).toBeNull(); // going back to the list later must not reopen it
  });

  test("test_FR_CHAT_12_dates_read_naturally", () => {
    const now = new Date(2026, 11, 14, 15, 0);
    expect(savedWhen(new Date(2026, 11, 14, 9, 5).toISOString(), now)).toMatch(/^Today, /);
    expect(savedWhen(new Date(2026, 11, 13, 23, 0).toISOString(), now)).toBe("Yesterday");
    expect(savedWhen(new Date(2026, 11, 2, 12, 0).toISOString(), now)).toMatch(/2/);
    expect(savedWhen("not a date", now)).toBe("");
  });
});
