import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * Light touch feedback on the phone (HCI: feedback for every action). Does nothing on the web,
 * where the Vibration API would buzz laptops oddly or be ignored, and never throws.
 */
export function tap(kind: "select" | "light" | "success" = "light"): void {
  if (Platform.OS === "web") return;
  const done =
    kind === "select"
      ? Haptics.selectionAsync()
      : kind === "success"
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  void Promise.resolve(done).catch(() => undefined);
}
