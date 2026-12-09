// Phase 1.6 / 2.2: the dropdown used for the language and level pickers.
// The first render of a full screen (fonts, icons, Modal) can take several seconds while all
// suites load in parallel; the assertions themselves are quick.
jest.setTimeout(20_000);
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/providers/profile-provider", () => ({ useProfile: () => ({ profile: null, update: jest.fn() }) }));

import { Dropdown } from "../dropdown";
import { languageOptions } from "../language-switcher";
import type { LanguageInfo } from "@/lib/languages";

// The menu opens where the control is; the test renderer has no layout, so report a fixed box.
beforeAll(() => {
  (View.prototype as unknown as { measureInWindow: (cb: (...n: number[]) => void) => void }).measureInWindow = (cb) =>
    cb(10, 10, 100, 30);
});

const options = [
  { value: "N5", label: "JLPT N5" },
  { value: "N4", label: "JLPT N4" },
  { value: "N3", label: "JLPT N3", locked: true, reason: "Finish N5 and N4 first." },
];

async function openMenu() {
  await fireEvent.press(screen.getByTestId("dd"));
  await act(async () => undefined);
}

describe("Dropdown", () => {
  test("selecting an option calls onSelect and closes", async () => {
    const onSelect = jest.fn();
    await render(<Dropdown testID="dd" value="N5" options={options} onSelect={onSelect} accessibilityLabel="Level" />);
    await openMenu();
    await fireEvent.press(screen.getByLabelText("JLPT N4"));
    expect(onSelect).toHaveBeenCalledWith("N4");
    expect(screen.queryByLabelText("JLPT N4")).toBeNull();
  });

  test("a locked option explains itself and cannot be chosen", async () => {
    const onSelect = jest.fn();
    await render(<Dropdown testID="dd" value="N5" options={options} onSelect={onSelect} accessibilityLabel="Level" />);
    await openMenu();
    await fireEvent.press(screen.getByLabelText("JLPT N3, locked"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("Finish N5 and N4 first.")).toBeTruthy();
  });

  test("choosing the current option does not call onSelect", async () => {
    const onSelect = jest.fn();
    await render(<Dropdown testID="dd" value="N5" options={options} onSelect={onSelect} accessibilityLabel="Level" />);
    await openMenu();
    await fireEvent.press(screen.getByLabelText("JLPT N5"));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("FR-LANG-05 language options", () => {
  const lang = (code: LanguageInfo["code"], name: string, available = true) =>
    ({ code, name, native: name, framework: "", levels: [], tts_locale: "", alphabet_lessons: false, available }) as LanguageInfo;
  const all = [lang("ja", "Japanese"), lang("ko", "Korean"), lang("zh", "Chinese"), lang("en", "English")];

  test("test_FR_LANG_05_all_offered_languages_studied_first", () => {
    const out = languageOptions(all, ["ja", "zh"], "ja");
    expect(out.map((o) => o.value)).toEqual(["ja", "zh", "ko", "en"]);
    expect(out[0].detail).toContain("progress is kept");
    expect(out[2].detail).toContain("choose a level");
  });

  test("test_FR_LANG_05_unavailable_languages_are_hidden_except_the_current_one", () => {
    const some = [lang("ja", "Japanese"), lang("ko", "Korean", false), lang("en", "English", false)];
    expect(languageOptions(some, ["ja", "en"], "en").map((o) => o.value)).toEqual(["ja", "en"]);
  });

  test("test_FR_LANG_05_without_the_server_list_the_studied_languages_remain", () => {
    expect(languageOptions(null, ["ja", "ko"], "ja").map((o) => o.value)).toEqual(["ja", "ko"]);
  });
});
