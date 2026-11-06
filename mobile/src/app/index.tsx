import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, colors, Screen, Title } from "@/components/ui";
import { getDueQueue } from "@/lib/reviews";
import { useProfile } from "@/providers/profile-provider";

/** Home screen for an onboarded learner. */
export default function HomeScreen() {
  const { profile } = useProfile();
  const [dueCount, setDueCount] = useState<number | null>(null);

  // Refresh the due count whenever the learner returns to this screen.
  useFocusEffect(
    useCallback(() => {
      getDueQueue()
        .then((queue) => setDueCount(queue.due_count))
        .catch(() => setDueCount(null));
    }, []),
  );

  if (!profile) return null;

  const greeting = profile.display_name ? `こんにちは、${profile.display_name}!` : "こんにちは!";
  const retention = Math.round(profile.desired_retention * 100);
  const reviewLabel =
    dueCount === null ? "Review flashcards" : `Review flashcards (${dueCount} due)`;

  return (
    <Screen>
      <Title>{greeting}</Title>
      <Body>
        Goal: {profile.target_cert} {profile.level} · Target recall {retention}%
      </Body>

      <Button title={reviewLabel} onPress={() => router.push("/review")} />
      <Button title="Conversation practice" onPress={() => router.push("/chat")} />
      <Button title="Roleplay scenarios" onPress={() => router.push("/roleplay")} />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Coming next</Text>
        <Text style={styles.cardItem}>• Speaking practice with instant feedback</Text>
      </View>

      <Button
        title="Profile and settings"
        variant="secondary"
        onPress={() => router.push("/profile")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  cardItem: { fontSize: 15, color: colors.muted },
});
