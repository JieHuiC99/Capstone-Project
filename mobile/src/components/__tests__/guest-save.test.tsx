// FR-AUTH-05: the guest's "save my progress" card.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/lib/guest", () => ({ saveGuestProgress: jest.fn() }));

import { saveGuestProgress } from "@/lib/guest";

import { GuestSave } from "../guest-save";

const save = saveGuestProgress as jest.Mock;
beforeEach(() => jest.clearAllMocks());

test("test_FR_AUTH_05_guest_card_explains_progress_stays_on_this_device", async () => {
  await render(<GuestSave />);
  expect(screen.getByText("You are using Lotl as a guest")).toBeTruthy();
  expect(screen.getByText(/kept on this device only/)).toBeTruthy();
});

test("test_FR_AUTH_05_guest_card_needs_an_email_and_password_then_asks_to_confirm", async () => {
  save.mockResolvedValue(null);
  await render(<GuestSave />);
  await act(async () => {
    await fireEvent.press(screen.getByText("Save my progress"));
  });
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText(/at least 6 characters/)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
  await fireEvent.changeText(screen.getByLabelText("Password"), "secret1");
  await act(async () => {
    await fireEvent.press(screen.getByText("Save my progress"));
  });
  expect(save).toHaveBeenCalledWith("me@example.com", "secret1");
  expect(screen.getByText(/open the email we sent to me@example.com/)).toBeTruthy();
});
