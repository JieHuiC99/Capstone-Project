import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { fonts, palette } from "@/theme";

/** Pure helper (tested): a phone held upright, which the 3D worlds ask to turn sideways. */
export function needsSideways(width: number, height: number, coarsePointer: boolean): boolean {
  return coarsePointer && height > width;
}

const coarse = () =>
  Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

type Lockable = ScreenOrientation & { lock?: (o: string) => Promise<void> };

/** Full screen, then lock to landscape (Chrome on Android allows it once in full screen). */
async function goSideways() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    await (screen.orientation as Lockable).lock?.("landscape");
  } catch {
    // Not allowed here (for example Safari): the learner turns the phone by hand.
  }
}

/**
 * The 3D street and café on a phone browser (13 Dec): they are played sideways. Upright, a
 * card asks to turn the phone, with a button that goes full screen and locks landscape where
 * the browser allows it. Leaving the world gives the screen back. Laptops are not affected.
 */
export function Sideways({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const [touch] = useState(coarse);
  const upright = needsSideways(width, height, touch);

  useEffect(() => {
    if (!touch) return;
    return () => {
      try {
        (screen.orientation as Lockable & { unlock?: () => void }).unlock?.();
        if (document.fullscreenElement) void document.exitFullscreen?.();
      } catch {
        // nothing to give back
      }
    };
  }, [touch]);

  return (
    <View style={styles.root}>
      {children}
      {upright ? (
        <View style={styles.cover} testID="turn-sideways">
          <Ionicons name="phone-landscape-outline" size={56} color={palette.roseDeep} />
          <Text style={styles.title}>Turn your phone sideways</Text>
          <Text style={styles.body}>Lotl&apos;s street and café are played in landscape.</Text>
          <Pressable accessibilityRole="button" onPress={() => void goSideways()} style={styles.button}>
            <Ionicons name="expand" size={18} color="#FFFFFF" />
            <Text style={styles.buttonText}>Play full screen</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 28,
    backgroundColor: palette.wash,
  },
  title: { fontFamily: fonts.bold, fontSize: 22, color: palette.ink, textAlign: "center" },
  body: { fontFamily: fonts.medium, fontSize: 15, color: palette.muted, textAlign: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: palette.roseDeep,
  },
  buttonText: { fontFamily: fonts.bold, fontSize: 15, color: "#FFFFFF" },
});
