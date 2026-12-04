import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import ConsentScreen from "@/app/consent";
import { recordConsent } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

const mockReplace = jest.fn();

jest.mock("@/lib/profile", () => ({
  CONSENT_VERSION: 1,
  recordConsent: jest.fn(),
}));
jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ replace: mockReplace }),
}));

describe("NFR-PRIV-01 consent screen", () => {
  beforeEach(() => jest.clearAllMocks());

  test("test_NFR_PRIV_01_agreeing_records_consent_and_updates_the_profile", async () => {
    const updated = { consent_required: false };
    (recordConsent as jest.Mock).mockResolvedValue(updated);
    await render(<ConsentScreen />);

    expect(screen.getByText(/I am 18 or older/)).toBeTruthy();
    await fireEvent(screen.getByLabelText("Take part in the retention study"), "valueChange", true);
    await fireEvent.press(screen.getByText("I agree"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(updated), { timeout: 5000 });
    expect(recordConsent).toHaveBeenCalledWith(1, true);
  });

  test("test_NFR_PRIV_01_optional_item_is_off_by_default", async () => {
    (recordConsent as jest.Mock).mockResolvedValue({});
    await render(<ConsentScreen />);
    await fireEvent.press(screen.getByText("I agree"));
    await waitFor(() => expect(recordConsent).toHaveBeenCalledWith(1, false), { timeout: 5000 });
  });

  test("test_NFR_PRIV_01_not_now_signs_out_without_recording", async () => {
    await render(<ConsentScreen />);
    await fireEvent.press(screen.getByText("Not now (sign out)"));
    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(recordConsent).not.toHaveBeenCalled();
  });

  test("test_NFR_PRIV_01_error_is_shown_and_nothing_changes", async () => {
    (recordConsent as jest.Mock).mockRejectedValue(new Error("This is not the current consent text."));
    await render(<ConsentScreen />);
    await fireEvent.press(screen.getByText("I agree"));
    expect(await screen.findByText(/not the current consent text/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
