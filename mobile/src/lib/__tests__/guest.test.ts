// FR-AUTH-05: guest sign-in (Supabase anonymous accounts).
const mockSignInAnonymously = jest.fn();
const mockUpdateUser = jest.fn();
jest.mock("../supabase", () => ({ supabase: { auth: { signInAnonymously: (...a: unknown[]) => mockSignInAnonymously(...a), updateUser: (...a: unknown[]) => mockUpdateUser(...a) } } }));

import { continueAsGuest, guestErrorMessage, saveGuestProgress } from "../guest";

beforeEach(() => jest.clearAllMocks());

test("test_FR_AUTH_05_guest_signs_in_without_email_or_password", async () => {
  mockSignInAnonymously.mockResolvedValue({ error: null });
  expect(await continueAsGuest()).toBeNull();
  expect(mockSignInAnonymously).toHaveBeenCalledWith();
});

test("test_FR_AUTH_05_guest_mode_switched_off_gives_a_plain_message", async () => {
  mockSignInAnonymously.mockResolvedValue({ error: { message: "Anonymous sign-ins are disabled" } });
  expect(await continueAsGuest()).toMatch(/not switched on yet/);
  expect(guestErrorMessage("Too many requests: rate limit")).toMatch(/Too many guests/);
  expect(guestErrorMessage("Something else")).toBe("Something else");
});

test("test_FR_AUTH_05_saving_progress_attaches_email_and_password_to_the_same_account", async () => {
  mockUpdateUser.mockResolvedValue({ error: null });
  expect(await saveGuestProgress("  me@example.com ", "secret1")).toBeNull();
  expect(mockUpdateUser).toHaveBeenCalledWith({ email: "me@example.com", password: "secret1" });
  mockUpdateUser.mockResolvedValue({ error: { message: "Email already registered" } });
  expect(await saveGuestProgress("me@example.com", "secret1")).toBe("Email already registered");
});
