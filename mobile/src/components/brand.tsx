import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { fonts, palette } from "@/theme";

/**
 * The "Lotl" wordmark: one component, so a custom brand font (`fonts.brand`) changes every
 * place the name appears at once. A small turquoise dot echoes the mascot's gills.
 */
export function Wordmark({
  size = 28,
  color = palette.rose,
  style,
}: {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const dot = Math.max(5, Math.round(size * 0.16));
  return (
    <View style={[styles.row, style]} accessible accessibilityRole="header" accessibilityLabel="Lotl">
      <Text style={[styles.text, { fontSize: size, lineHeight: Math.round(size * 1.1), color, letterSpacing: -size * 0.03 }]}>
        Lotl
      </Text>
      <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2, marginBottom: size * 0.18 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  text: { fontFamily: fonts.brand },
  dot: { backgroundColor: palette.turquoise },
});
