import { useSyncExternalStore } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { serverWaker } from "@/lib/api";
import { fonts, palette } from "@/theme";

/**
 * Shown only while a sleeping hosted server wakes up (ADR-023): the first visit after a quiet
 * spell can take about a minute. Hidden on the laptop, where the server answers at once.
 */
export function ServerWakeBanner() {
  const state = useSyncExternalStore(serverWaker.subscribe, serverWaker.getState);
  const insets = useSafeAreaInsets();
  if (state !== "waking") return null;
  return (
    <View
      style={[styles.banner, { paddingTop: insets.top + 8 }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel="Waking the server. This can take up to a minute after a quiet spell."
    >
      <ActivityIndicator color={palette.lotlOutline} />
      <Text style={styles.text}>
        Waking the server… this can take up to a minute after a quiet spell.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: palette.lotlCream,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  text: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: palette.ink },
});
