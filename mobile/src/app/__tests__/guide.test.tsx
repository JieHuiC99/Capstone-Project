// 15 Dec: "I did not know where to start": the getting-started guide.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock("@/providers/profile-provider", () => ({ useProfile: () => ({ profile: { target_language: "ja" } }) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { router } from "expo-router";

import { GUIDE_SEEN_KEY, hasSeenGuide } from "@/lib/guide";

import GuideScreen from "../guide";

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("the getting-started guide", () => {
  test("test_FR_UI_06_says_what_to_do_first_and_what_each_part_gives_you", async () => {
    await render(<GuideScreen />);
    expect(screen.getByText("Welcome to Lotl")).toBeTruthy();
    expect(screen.getByText("1. Learn your first words")).toBeTruthy();
    expect(screen.getByText("2. Talk with Lotl in Japanese")).toBeTruthy();
    expect(screen.getByText(/Type it in English and Lotl says it in Japanese for you/)).toBeTruthy();
    expect(screen.getAllByText(/Why it helps:/).length).toBe(5);
    expect(screen.getByText("A good day takes about 15 minutes")).toBeTruthy();
  });

  test("test_FR_UI_06_each_step_opens_that_part_of_the_app", async () => {
    await render(<GuideScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByText("Start a chat"));
    });
    expect(router.push).toHaveBeenCalledWith("/chat");
  });

  test("test_FR_UI_06_opening_the_guide_is_remembered_so_home_stops_offering_it", async () => {
    expect(await hasSeenGuide()).toBe(false);
    await render(<GuideScreen />);
    await act(async () => {});
    expect(await AsyncStorage.getItem(GUIDE_SEEN_KEY)).toBe("1");
    expect(await hasSeenGuide()).toBe(true);
  });

  test("test_FR_UI_06_the_3d_step_starts_on_the_street_not_inside_the_cafe", async () => {
    await render(<GuideScreen />);
    expect(screen.getByText("3. Walk down the 3D street")).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByText("Walk the street"));
    });
    expect(router.push).toHaveBeenCalledWith("/street");
  });
});
