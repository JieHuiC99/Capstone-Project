import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/motion";
import { PressCard } from "@/components/ui";
import type { Deck } from "@/lib/decks";
import { fonts, palette, type } from "@/theme";

/**
 * One deck with its counts (FR-FSRS-14), on the Decks list and on the Review deck picker.
 * Tapping the tile opens the deck; with `onStudy` it also has a Study button that starts a session.
 */
export function DeckTile({ deck, onStudy }: { deck: Deck; onStudy?: () => void }) {
  const c = deck.counts;
  return (
    <PressCard
      accessibilityLabel={`${deck.name}: ${c.total} cards, ${c.due_now} due, ${c.new} new`}
      onPress={() => router.push(`/decks/${deck.id}` as Href)}
      style={styles.tile}
    >
      <View style={styles.tileHead}>
        <View style={[styles.badge, deck.builtin && styles.badgeCourse]}>
          <Ionicons name={deck.builtin ? "school" : "albums"} size={20} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {deck.name}
          </Text>
          <Text style={type.micro} numberOfLines={1}>
            {deck.description || `${c.total} cards`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={palette.muted} />
      </View>
      <View style={styles.counts}>
        <Count label="New" value={c.new} color={palette.rose} />
        <Count label="Learning" value={c.learning} color={palette.warn} />
        <Count label="Due" value={c.due_now} color={palette.turquoiseDeep} />
        <Count label="Total" value={c.total} color={palette.ink} />
      </View>
      <View style={styles.bar} accessibilityLabel={`${Math.round(c.progress * 100)}% learnt`}>
        <View style={[styles.barFill, { width: `${Math.round(c.progress * 100)}%` }]} />
      </View>
      <Text style={type.micro}>
        {Math.round(c.progress * 100)}% learnt · {c.studied_today} studied today
      </Text>
      {onStudy ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Study ${deck.name}`}
          disabled={c.total === 0}
          onPress={onStudy}
          style={[styles.study, c.total === 0 && { opacity: 0.5 }]}
        >
          <Ionicons name="play" size={16} color="#FFFFFF" />
          <Text style={styles.studyText}>Study</Text>
        </PressableScale>
      ) : null}
    </PressCard>
  );
}

function Count({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.count}>
      <Text style={[styles.countValue, { color }]}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { gap: 14, flex: 1 },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: palette.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCourse: { backgroundColor: palette.turquoiseDeep },
  counts: { flexDirection: "row", justifyContent: "space-between" },
  count: { alignItems: "center", minWidth: 56 },
  countValue: { fontFamily: fonts.bold, fontSize: 22 },
  countLabel: { fontFamily: fonts.semibold, fontSize: 12, color: palette.muted },
  bar: { height: 8, borderRadius: 4, backgroundColor: palette.roseSoft, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4, backgroundColor: palette.rose },
  study: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.rose,
  },
  studyText: { fontFamily: fonts.bold, fontSize: 15, color: "#FFFFFF" },
});
