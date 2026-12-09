// FR-AUTH-02 (Phase 6): the profile in groups. The display name saves on its own and stays in sync
// with the saved profile; every preference saves as it changes and says so; reminder permission
// never blocks a save; deletions confirm with a sheet that works on the web.
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.setTimeout(20_000);

import type { Profile } from "@/lib/profile";

const mockUpdate = jest.fn();
let mockFail: Error | null = null;
let mockSetProfile: (p: Profile) => void = () => undefined;

jest.mock("@/providers/profile-provider", () => {
  const React = require("react");
  const Ctx = React.createContext(null);
  return { useProfile: () => React.useContext(Ctx), __Ctx: Ctx };
});
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn(), getSession: jest.fn() } } }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "http://api", supabaseUrl: "x", supabasePublishableKey: "x" } }));
jest.mock("@/lib/reminders", () => ({ requestReminderPermission: jest.fn() }));
jest.mock("@/lib/voice", () => ({ deleteAccount: jest.fn(), deleteVoiceData: jest.fn() }));
jest.mock("@/lib/stats", () => ({ getStats: jest.fn() }));
jest.mock("@/lib/speech", () => ({
  LANGUAGE_NAMES: { ja: "Japanese", ko: "Korean", zh: "Chinese", en: "English" },
  SPEECH_RATES: [{ value: 0.9, label: "Normal" }, { value: 0.7, label: "Slow" }],
  setSpeechRate: jest.fn(async () => undefined),
  speakLearning: jest.fn(),
  speechRate: jest.fn(async () => 0.9),
}));
jest.mock("@/lib/languages", () => ({
  ...jest.requireActual("@/lib/languages"),
  getLanguages: jest.fn(async () => [
    { code: "ja", name: "Japanese", native: "日本語", available: true },
    { code: "ko", name: "Korean", native: "한국어", available: true },
  ]),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { useCallback, useState } from "react";

import ProfileScreen from "@/app/(tabs)/profile";
import { ApiError } from "@/lib/api";
import { requestReminderPermission } from "@/lib/reminders";
import { getStats } from "@/lib/stats";
// The mocked provider module exposes its context, so the harness can supply a real, stateful profile.
const { __Ctx } = require("@/providers/profile-provider") as { __Ctx: import("react").Context<unknown> };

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
  show_translation: true,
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

/** The real provider keeps the profile in state and replaces it with what the server returns. */
function Harness({ initial }: { initial: Profile }) {
  const [profile, setProfile] = useState(initial);
  mockSetProfile = setProfile;
  const update = useCallback(async (changes: Partial<Profile>) => {
    mockUpdate(changes);
    if (mockFail) throw mockFail;
    let next = initial;
    setProfile((p) => (next = { ...p, ...changes }));
    return next;
  }, [initial]);
  return (
    <__Ctx.Provider value={{ profile, update }}>
      <ProfileScreen />
    </__Ctx.Provider>
  );
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
const open = async (profile: Profile = base) => {
  await render(<Harness initial={profile} />);
  await flush();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFail = null;
  (getStats as jest.Mock).mockResolvedValue({ streak: 4 });
  (requestReminderPermission as jest.Mock).mockReset();
});

describe("the header card", () => {
  test("test_FR_AUTH_02_shows_name_course_level_and_streak", async () => {
    await open();
    expect(screen.getByRole("header", { name: "Aiko" })).toBeTruthy();
    expect(screen.getByText("Signed in as a@example.com")).toBeTruthy();
    expect(screen.getAllByText("日本語 · Japanese").length).toBeGreaterThan(0); // header chip (and the picker)
    expect(screen.getAllByText("JLPT N5").length).toBeGreaterThan(0);
    expect(screen.getByText("4-day streak")).toBeTruthy();
  });

  test("test_FR_AUTH_02_the_streak_is_left_out_while_it_is_unknown", async () => {
    (getStats as jest.Mock).mockRejectedValue(new Error("offline"));
    await open();
    expect(screen.queryByText(/-day streak/)).toBeNull();
  });

  test("test_FR_AUTH_02_settings_come_in_five_groups", async () => {
    await open();
    for (const group of ["Account", "Course and level", "Learning preferences", "Voice", "Privacy"]) {
      expect(screen.getByRole("header", { name: group })).toBeTruthy();
    }
  });

  test("test_FR_AUTH_02_the_email_is_shown_but_not_editable", async () => {
    await open();
    expect(screen.getByLabelText("Email: a@example.com. Read only.")).toBeTruthy();
    expect(screen.queryByLabelText("Email")).toBeNull(); // no text box for it
  });
});

describe("FR-AUTH-02 profile display name", () => {
  test("test_FR_AUTH_02_name_saves_on_blur_with_only_the_name", async () => {
    await open();
    const field = screen.getByLabelText("Display name");
    await fireEvent.changeText(field, "  Haruto ");
    await fireEvent(field, "blur");
    await flush();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith({ display_name: "Haruto" });
    expect(screen.getByText("Name saved.")).toBeTruthy();
  });

  test("test_FR_AUTH_02_save_name_button_and_blur_send_one_request", async () => {
    await open();
    const field = screen.getByLabelText("Display name");
    await fireEvent.changeText(field, "Haruto");
    await fireEvent(field, "blur"); // the blur's request is still in flight...
    await fireEvent.press(screen.getByLabelText("Save name")); // ...when the button is pressed
    await flush();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  test("test_FR_AUTH_02_unchanged_or_blank_name_is_not_sent", async () => {
    await open();
    const field = screen.getByLabelText("Display name");
    await fireEvent(field, "blur");
    await fireEvent.changeText(field, "   ");
    await fireEvent(field, "blur");
    await flush();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  test("test_FR_AUTH_02_name_resyncs_when_the_profile_changes", async () => {
    await open();
    await act(async () => mockSetProfile({ ...base, display_name: "Saved elsewhere" }));
    await flush();
    expect(screen.getByLabelText("Display name").props.value).toBe("Saved elsewhere");
  });

  test("test_FR_AUTH_02_a_refused_name_shows_the_servers_message", async () => {
    mockFail = new ApiError(400, "Please correct the highlighted fields.", { display_name: ["Too long."] });
    await open();
    await fireEvent.changeText(screen.getByLabelText("Display name"), "Haruto");
    await fireEvent(screen.getByLabelText("Display name"), "blur");
    await flush();
    expect(screen.getByText("Too long.")).toBeTruthy();
  });
});

describe("preferences save as they change", () => {
  test("test_FR_AUTH_02_a_switch_saves_at_once_and_says_so", async () => {
    await open();
    await fireEvent(screen.getByLabelText("Show furigana"), "valueChange", false);
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ show_furigana: false });
    expect(screen.getByLabelText("Show furigana").props.value).toBe(false);
    expect(screen.getAllByText("Saved").length).toBeGreaterThan(0);
  });

  test("test_FR_AUTH_02_target_recall_saves_when_chosen", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("95%"));
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ desired_retention: 0.95 });
  });

  test("test_FR_AUTH_02_the_romanization_switch_keeps_the_other_courses_settings", async () => {
    await open({ ...base, target_language: "ja", romanization: { ko: true } });
    await fireEvent(screen.getByLabelText("Show romaji"), "valueChange", true);
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ romanization: { ko: true, ja: true } });
  });

  test("test_FR_AUTH_02_a_refused_change_goes_back_and_says_why", async () => {
    mockFail = new ApiError(400, "Please correct the highlighted fields.", { desired_retention: ["Must be between 0.70 and 0.97."] });
    await open();
    await fireEvent(screen.getByLabelText("Show furigana"), "valueChange", false);
    await flush();
    expect(screen.getByLabelText("Show furigana").props.value).toBe(true); // the old value is back
    expect(screen.getByText(/Couldn't save: Must be between 0.70 and 0.97./)).toBeTruthy();
  });

  test("test_FR_AUTH_02_tutor_role_is_part_of_the_account_group", async () => {
    await open();
    await fireEvent(screen.getByLabelText("I am a tutor"), "valueChange", true);
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ role: "tutor" });
  });
});

describe("course and level", () => {
  test("test_FR_LANG_06_a_real_level_saves_and_a_locked_one_cannot_be_chosen", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("JLPT N4"));
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ level: "N4" });
    mockUpdate.mockClear();
    const locked = screen.getByLabelText(/^JLPT N3, locked/);
    await fireEvent.press(locked);
    await flush();
    expect(mockUpdate).not.toHaveBeenCalled(); // N3 is not a course level (FR-LANG-06)
  });

  test("test_FR_LANG_05_switching_course_saves_only_the_language", async () => {
    await open();
    await fireEvent.press(await screen.findByLabelText("한국어 · Korean"));
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ target_language: "ko" });
  });
});

describe("reminders never block saving", () => {
  test("test_FR_AUTH_02_refused_reminder_permission_keeps_reminders_off_and_other_settings_still_save", async () => {
    (requestReminderPermission as jest.Mock).mockResolvedValue(false);
    await open();
    await fireEvent(screen.getByLabelText("Review reminders"), "valueChange", true);
    await flush();
    expect(screen.getByText(/reminders stay off/)).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    await fireEvent(screen.getByLabelText("Show furigana"), "valueChange", false);
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ show_furigana: false });
  });

  test("test_FR_AUTH_02_allowed_permission_turns_reminders_on", async () => {
    (requestReminderPermission as jest.Mock).mockResolvedValue(true);
    await open();
    await fireEvent(screen.getByLabelText("Review reminders"), "valueChange", true);
    await flush();
    expect(mockUpdate).toHaveBeenCalledWith({ reminder_enabled: true });
    expect(screen.getByLabelText("07:30")).toBeTruthy(); // the time choices appear
  });

  test("test_FR_AUTH_02_turning_reminders_off_does_not_ask_permission", async () => {
    await open({ ...base, reminder_enabled: true });
    await fireEvent(screen.getByLabelText("Review reminders"), "valueChange", false);
    await flush();
    expect(requestReminderPermission).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({ reminder_enabled: false });
  });
});

describe("FR-PRIV-01 delete confirmations", () => {
  test("test_FR_PRIV_01_delete_account_asks_in_a_sheet", async () => {
    await open();
    expect(screen.queryByText("Delete your account?")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Delete account"));
    expect(screen.getByText("Delete your account?")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Cancel"));
    expect(screen.queryByText("Delete your account?")).toBeNull();
  });

  test("test_FR_PRIV_01_delete_voice_data_asks_in_a_sheet", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Delete voice data"));
    expect(screen.getByText("Delete voice data?")).toBeTruthy();
  });
});
