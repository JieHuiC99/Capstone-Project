// NFR-USAB-01 phone layout: touch feedback on phones, nothing on the web.
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import { tap } from "@/lib/haptics";

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.reject(new Error("no vibrator"))),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
}));

describe("NFR_USAB_01 haptics", () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    jest.clearAllMocks();
  });

  test("does nothing on the web", () => {
    Platform.OS = "web";
    tap("select");
    tap();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  test("buzzes on Android and never throws when the device has no vibrator", () => {
    Platform.OS = "android";
    tap("select");
    expect(Haptics.selectionAsync).toHaveBeenCalled();
    expect(() => tap("light")).not.toThrow();
  });
});
