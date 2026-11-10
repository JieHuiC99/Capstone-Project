import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, colors, Screen, Title } from "@/components/ui";
import { cacheQueue, syncPending } from "@/lib/offline";
import { scheduleReviewReminder } from "@/lib/reminders";
import { getDueQueue } from "@/lib/reviews";
import { getStats, type Stats } from "@/lib/stats";
import { useProfile } from "@/providers/profile-provider";

/** Home: today's reviews first, then a short progress summary and quick actions. */
export default function HomeScreen() {
  const { profile } = useProfile();
  const [dueCount, setDueCount] = useState<number | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);

  // Refresh whenever the learner returns to this screen.
  useFocusEffect(
    useCallback(() => {
      syncPending()
        .catch(() => undefined)
        .then(() => getDueQueue())
        .then((queue) => {
          setDueCount(queue.due_count);
          void cacheQueue(queue.cards); // for offline review (FR-FSRS-05)
          // FR-FSRS-04: reminder at the chosen time on the first day cards are due.
          void scheduleReviewReminder({
            enabled: Boolean(profile?.reminder_enabled),
            time: profile?.reminder_time ?? null,
            dueCount: queue.due_count,
            nextDue: queue.next_due,
          }).catch(() => undefined);
        })
        .catch(() => setDueCount(null));
      getStats(7)
        .then(setStats)
        .catch(() => setStats(null));
    }, [profile?.reminder_enabled, profile?.reminder_time]),
  );

  if (!profile) return null;

  const greeting = profile.display_name ? `こんにちは、${profile.display_name}!` : "こんにちは!";
  const reviewedThisWeek = stats?.reviews_per_day.reduce((sum, d) => sum + d.count, 0) ?? null;
  const recall = stats?.retention.rate;

  return (
    <Screen>
      <View>
        <Title>{greeting}</Title>
        <Body>
          Studying for {profile.target_cert} {profile.level}
        </Body>
      </View>

      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Flashcards due now</Text>
        <Text style={styles.heroValue} accessibilityLabel={`${dueCount ?? "unknown"} cards due`}>
          {dueCount === null ? "–" : dueCount}
        </Text>
        <Button
          title={dueCount ? "Start review" : "Check flashcards"}
          onPress={() => router.navigate("/review")}
        />
      </View>

      <View style={styles.tiles}>
        <Tile label="Reviews this week" value={reviewedThisWeek === null ? "–" : `${reviewedThisWeek}`} />
        <Tile label="Measured recall" value={recall === null || recall === undefined ? "–" : `${Math.round(recall * 100)}%`} />
        <Tile
          label="Readiness"
          value={stats?.readiness.value === null || !stats ? "–" : `${stats.readiness.value}`}
        />
      </View>

      <Text style={styles.section}>Practise</Text>
      <QuickAction icon="chatbubbles-outline" title="Have a conversation" onPress={() => router.push("/chat")} />
      <QuickAction icon="mic-outline" title="Speaking practice" onPress={() => router.push("/practice")} />
      <QuickAction icon="grid-outline" title="All activities" onPress={() => router.navigate("/learn")} />
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function QuickAction({
  icon,
  title,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={colors.primary} />
      <Text style={styles.actionText}>{title}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 6,
  },
  heroLabel: { fontSize: 14, color: colors.muted },
  heroValue: { fontSize: 44, fontWeight: "700", color: colors.text, marginBottom: 6 },
  tiles: { flexDirection: "row", gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 2,
  },
  tileValue: { fontSize: 20, fontWeight: "700", color: colors.text },
  tileLabel: { fontSize: 12, color: colors.muted, textAlign: "center" },
  section: { fontSize: 16, fontWeight: "600", color: colors.text, marginTop: 4 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  actionText: { flex: 1, fontSize: 16, color: colors.text },
  pressed: { opacity: 0.7 },
});
