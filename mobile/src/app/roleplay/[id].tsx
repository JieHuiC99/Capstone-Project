import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, colors, ErrorMessage, Screen } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { getConversation, type Conversation, type PartnerMessage } from "@/lib/chat";
import { cafeProgress, glAvailable, isCafeScenario } from "@/world/cafe-state";
import { Sideways } from "@/world/sideways";
import { praise } from "@/lib/partner-text";
import { CafeWorld } from "@/world/cafe/cafe-world";

/** One roleplay session, driven by the scenario's state machine (FR-RP-01, FR-RP-02). */
export default function RoleplayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The café scenarios open as a first-person 3D café; without WebGL, or if the scene
  // fails, the screen falls back to the plain 2D roleplay.
  const [sceneFailed, setSceneFailed] = useState(() => !glAvailable());

  useEffect(() => {
    getConversation(Number(id))
      .then(setConversation)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} />
      </Screen>
    );
  }
  if (!conversation) return <CenteredLoading />;

  const lastPartner = [...conversation.transcript]
    .reverse()
    .find((m): m is PartnerMessage => m.role === "assistant");
  const added = conversation.transcript.flatMap((m) =>
    m.role === "assistant" ? (m.vocabulary_added ?? []) : [],
  );
  const finished = Boolean(conversation.completed_at);

  const slug = conversation.scenario?.slug;
  const showCafe = isCafeScenario(slug) && !sceneFailed;

  const view = (
    <ConversationView
      conversation={conversation}
      onChange={setConversation}
      header={
        !finished && lastPartner?.hint ? (
          <View style={styles.hint}>
            <Text style={styles.hintLabel}>Tip</Text>
            <Text style={styles.hintText}>{lastPartner.hint}</Text>
          </View>
        ) : null
      }
      footer={
        finished ? (
          <View style={styles.done}>
            <Text style={styles.doneTitle}>{praise(conversation.language)} Scenario complete.</Text>
            <Text style={styles.hintText}>
              {added.length
                ? `${added.length} new flashcard${added.length === 1 ? "" : "s"} added.`
                : "Its vocabulary is already in your flashcards."}
            </Text>
            <Button
              title="See my summary"
              onPress={() => router.push(`/summary/${conversation.id}` as Href)}
            />
            <Button title="Review flashcards" variant="secondary" onPress={() => router.navigate("/review")} />
            <Button title="Back to scenarios" variant="secondary" onPress={() => router.back()} />
          </View>
        ) : undefined
      }
    />
  );

  if (!showCafe || !slug) {
    return (
      <>
        <Stack.Screen options={{ orientation: "portrait", headerShown: true }} />
        {view}
      </>
    );
  }
  const { partnerTurns, completed } = cafeProgress(conversation);
  // The café fills the screen in landscape on the phone (no header: it has its own back button).
  return (
    <>
      <Stack.Screen options={{ orientation: "landscape", headerShown: false }} />
      <Sideways>
      <CafeWorld
      slug={slug}
      partnerTurns={partnerTurns}
      completed={completed}
      conversation={view}
      onError={(e) => {
        console.warn("[cafe] 3D café failed, showing the 2D roleplay", e);
        setSceneFailed(true);
      }}
      onLeave={() => router.back()}
      />
      </Sideways>
    </>
  );
}

const styles = StyleSheet.create({
  hint: {
    backgroundColor: colors.selected,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  hintLabel: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  hintText: { fontSize: 14, color: colors.text },
  done: { gap: 10 },
  doneTitle: { fontSize: 17, fontFamily: fonts.bold, color: colors.text },
});
