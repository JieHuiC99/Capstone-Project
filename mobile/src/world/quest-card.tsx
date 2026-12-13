import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { colors } from "@/components/ui";
import { fonts } from "@/theme";

import type { QuestStatus } from "./quests";

/**
 * The quest checklist in the corner of a 3D world: open on a wide screen, a small "Quests 1/4"
 * tag on a narrow one (so it never covers the scene); tap the header to open or close it.
 */
export function QuestCard({ items, testID = "quest-card" }: { items: QuestStatus[]; testID?: string }) {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(width >= 900);
  const done = items.filter((i) => i.done).length;
  const all = done === items.length;
  const next = items.find((i) => !i.done);

  return (
    <View style={styles.card} testID={testID}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Quests, ${done} of ${items.length} done. ${open ? "Hide" : "Show"} the list.`}
        style={styles.head}
        hitSlop={6}
        testID={`${testID}-toggle`}
      >
        <Ionicons name={all ? "trophy" : "flag"} size={16} color={all ? "#B7791F" : colors.primary} />
        <Text style={styles.title}>{all ? "All quests done!" : `Quests ${done}/${items.length}`}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.text} />
      </Pressable>
      {open ? (
        <View style={styles.list} accessibilityLiveRegion="polite">
          {items.map((item) => (
            <View key={item.def.id} style={styles.row} testID={`${testID}-${item.def.id}`}>
              <Ionicons
                name={item.done ? "checkmark-circle" : "ellipse-outline"}
                size={18}
                color={item.done ? "#2F855A" : colors.text}
              />
              <View style={styles.rowText}>
                <Text style={[styles.label, item.done && styles.labelDone]}>
                  {item.def.label}
                  {item.goal > 1 && !item.done ? `  ${item.count}/${item.goal}` : ""}
                </Text>
                {item === next ? <Text style={styles.hint}>{item.def.hint}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    top: 64,
    left: 12,
    maxWidth: 240,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.text },
  list: { gap: 8, paddingBottom: 2 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  rowText: { flex: 1, gap: 2 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  labelDone: { textDecorationLine: "line-through", opacity: 0.6 },
  hint: { fontFamily: fonts.medium, fontSize: 12, color: colors.text, opacity: 0.75 },
});
