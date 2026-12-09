import { StyleSheet, Text, View } from "react-native";

import { fonts, palette } from "@/theme";

export type LessonStatus = "locked" | "available" | "completed";

/** Letters shown in a lesson's thumbnail (longer lessons end with "+N"). */
export const THUMB_MAX = 8;

/**
 * A small chart of a lesson's letters on the Kana lesson road (Phase 6): the letters already
 * learnt are shaded teal, the next lesson's are pink, locked ones are grey. It shows real
 * progress at a glance. Decorative: the lesson's own label already says its status.
 */
export function LessonThumb({ kana, learnt, status }: { kana: string[]; learnt: number; status: LessonStatus }) {
  const shown = kana.slice(0, THUMB_MAX);
  return (
    <View style={styles.thumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="lesson-thumb">
      {shown.map((k, i) => (
        <View
          key={`${k}-${i}`}
          testID={`thumb-${i}-${status === "completed" || i < learnt ? "learnt" : status}`}
          style={[
            styles.cell,
            status === "locked" && styles.locked,
            status === "available" && styles.next,
            (status === "completed" || i < learnt) && styles.learnt,
          ]}
        >
          <Text style={[styles.char, status === "locked" && { color: palette.muted }]}>{k}</Text>
        </View>
      ))}
      {kana.length > THUMB_MAX ? <Text style={styles.more}>+{kana.length - THUMB_MAX}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 6 },
  cell: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  next: { borderColor: palette.blush, backgroundColor: palette.roseSoft },
  learnt: { borderColor: palette.turquoise, backgroundColor: palette.turquoiseSoft },
  locked: { backgroundColor: palette.canvas },
  char: { fontSize: 15, fontWeight: "700", color: palette.ink },
  more: { fontFamily: fonts.bold, fontSize: 12, color: palette.muted, marginLeft: 2 },
});
