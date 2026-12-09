// FR-AUTH-02: the display name saves on its own and stays in sync with the saved profile;
// The first render of a full screen (fonts, icons, Modal) can take several seconds while all
// suites load in parallel; the assertions themselves are quick.
jest.setTimeout(20_000);
// reminder permission never blocks a save; deletions confirm with a sheet that works on web.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import type { Profile } from "@/lib/profile";

const mockUpdate = jest.fn();
let mockProfile: Profile;
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ profile: mockProfile, update: mockUpdate }),
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn(), getSession: jest.fn() } } }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "http://api", supabaseUrl: "x", supabasePublishableKey: "x" } }));
jest.mock("@/lib/reminders", () => ({ requestReminderPermission: jest.fn() }));
jest.mock("@/lib/voice", () => ({ deleteAccount: jest.fn(), deleteVoiceData: jest.fn() }));
jest.mock("@/lib/speech", () => ({
  LANGUAGE_NAMES: { ja: "Japanese", ko: "Korean", zh: "Chinese", en: "English" },
  SPEECH_RATES: [{ value: 0.9, label: "Normal" }],
  setSpeechRate: jest.fn(async () => undefined),
  speakLearning: jest.fn(),
  speechRate: jest.fn(async () => 0.9),
}));
jest.mock("@/lib/languages", () => ({
  ...jest.requireActual("@/lib/languages"),
  getLanguages: jest.fn(async () => []),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import ProfileScreen from "@/app/(tabs)/profile";
import { requestReminderPermission } from "@/lib/reminders";

const base: Profile = {
  user_id: "u1",
  email: "a@example.com",
  display_name: "Aiko",
  target_cert: "JLPT",
  target_language: "ja",
  level: "N5",
  studied_languages: ["ja"],
  desired_retention: 0.9,
  show_furigana: true,
  romanization: {},
  reminder_enabled: false,
  reminder_time: "19:00:00",
  study_kana: false,
  mistakes_to_reviews: true,
  role: "learner",
  consent_version: 1,
  consented_at: null,
  retention_study: false,
  consent_required: false,
  created_at: "",
  updated_at: "",
};

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

beforeEach(() => {
  mockProfile = { ...base };
  mockUpdate.mockReset().mockImplementation(async (changes: Partial<Profile>) => ({ ...mockProfile, ...changes }));
  (requestReminderPermission as jest.Mock).mockReset();
});

describe("FR-AUTH-02 profile display name", () => {
  test("test_FR_AUTH_02_name_saves_on_blur_with_only_the_name", async () => {
    await render(<ProfileScreen />);
    await flush();
    const field = screen.getByLabelText("Display name");
    await fireEvent.changeText(field, "  Haruto ");
    await fireEvent(field, "blur");
    await flush();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith({ display_name: "Haruto" });
    expect(screen.getByText("Name saved.")).toBeTruthy();
  });

  test("test_FR_AUTH_02_save_name_button_and_blur_send_one_request", async () => {
    await render(<ProfileScreen />);
    await flush();
    let finish: (p: Profile) => void = () => undefined;
    mockUpdate.mockImplementation(() => new Promise<Profile>((resolve) => (finish = resolve)));
    const field = screen.getByLabelText("Display name");
    await fireEvent.changeText(field, "Haruto");
    await fireEvent(field, "blur"); // the blur's request is still in flight...
    await fireEvent.press(screen.getByLabelText("Save name")); // ...when the button is pressed
    await act(async () => finish({ ...mockProfile, display_name: "Haruto" }));
    await flush();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  test("test_FR_AUTH_02_unchanged_or_blank_name_is_not_sent", async () => {
    await render(<ProfileScreen />);
    await flush();
    const field = screen.getByLabelText("Display name");
    await fireEvent(field, "blur");
    await fireEvent.changeText(field, "   ");
    await fireEvent(field, "blur");
    await flush();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  test("test_FR_AUTH_02_name_resyncs_when_the_profile_changes", async () => {
    const view = await render(<ProfileScreen />);
    await flush();
    mockProfile = { ...base, display_name: "Saved elsewhere" };
    await view.rerender(<ProfileScreen />);
    await flush();
    expect(screen.getByLabelText("Display name").props.value).toBe("Saved elsewhere");
  });

  test("test_FR_AUTH_02_refused_reminder_permission_still_saves_the_profile", async () => {
    (requestReminderPermission as jest.Mock).mockResolvedValue(false);
    await render(<ProfileScreen />);
    await flush();
    await fireEvent.changeText(screen.getByLabelText("Display name"), "Haruto");
    await fireEvent(screen.getByLabelText("Review reminders"), "valueChange", true);
    await fireEvent.press(screen.getByLabelText("Save changes"));
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ display_name: "Haruto", reminder_enabled: false }),
    );
    expect(screen.getByText(/reminders stay off/)).toBeTruthy();
  });

  test("test_FR_AUTH_02_reminders_already_on_do_not_ask_permission_again", async () => {
    mockProfile = { ...base, reminder_enabled: true };
    await render(<ProfileScreen />);
    await flush();
    await fireEvent.press(screen.getByLabelText("Save changes"));
    await flush();
    expect(requestReminderPermission).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ reminder_enabled: true }));
  });
});

describe("FR-PRIV-01 delete confirmations", () => {
  test("test_FR_PRIV_01_delete_account_asks_in_a_sheet", async () => {
    await render(<ProfileScreen />);
    await flush();
    expect(screen.queryByText("Delete your account?")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Delete account"));
    expect(screen.getByText("Delete your account?")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Cancel"));
    expect(screen.queryByText("Delete your account?")).toBeNull();
  });

  test("test_FR_PRIV_01_delete_voice_data_asks_in_a_sheet", async () => {
    await render(<ProfileScreen />);
    await flush();
    await fireEvent.press(screen.getByLabelText("Delete voice data"));
    expect(screen.getByText("Delete voice data?")).toBeTruthy();
  });
});
