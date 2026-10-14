import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, colors, Screen, Title } from "@/components/ui";
import { useProfile } from "@/providers/profile-provider";

/** Home screen for an onboarded learner. Learning modules are added in later sprints. */
export default function HomeScreen() {
  const { profile } = useProfile();
  if (!profile) return null;

  const greeting = profile.display_name ? `こんにちは、${profile.display_name}!` : "こんにちは!";
  const retention = Math.round(profile.desired_retention * 100);

  return (
    <Screen>
      <Title>{greeting}</Title>
      <Body>
        Goal: {profile.target_cert} {profile.level} · Target recall {retention}%
      </Body>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Coming next</Text>
        <Text style={styles.cardItem}>• Flashcard review scheduled by FSRS</Text>
        <Text style={styles.cardItem}>• Conversation practice with grammar feedback</Text>
        <Text style={styles.cardItem}>• Speaking practice with instant feedback</Text>
      </View>

      <Button title="Profile and settings" variant="secondary" onPress={() => router.push("/profile")} />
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
