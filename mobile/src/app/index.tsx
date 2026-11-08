import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { Body, Button, Screen, Title } from "@/components/ui";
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
      <Button title="Speaking practice" onPress={() => router.push("/practice")} />
      <Button title="Mock test" onPress={() => router.push("/cert")} />
      <Button title="Progress" variant="secondary" onPress={() => router.push("/progress")} />

      <Button
        title="Profile and settings"
        variant="secondary"
        onPress={() => router.push("/profile")}
      />
    </Screen>
  );
}
