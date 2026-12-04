import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, colors, ErrorMessage, Screen } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { getConversation, type Conversation, type PartnerMessage } from "@/lib/chat";
import { cafeProgress, glAvailable, isCafeScenario } from "@/world/cafe-state";
import { CafeWorld } from "@/world/cafe-world";

/** One roleplay session, driven by the scenario's state machine (FR-RP-01, FR-RP-02). */
export default function RoleplayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The café scenarios show a 3D café above the conversation; without WebGL, or if the
  // canvas fails, the screen falls back to the plain 2D roleplay.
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

  // One wrapper in both cases, so a scene failure mid-conversation keeps the typed draft.
  return (
    <View style={styles.column}>
      {showCafe && slug ? (
        <CafeWorld
          slug={slug}
          {...cafeProgress(conversation)}
          onError={(e) => {
            console.warn("[cafe] 3D scene failed, showing the 2D roleplay", e);
            setSceneFailed(true);
          }}
        />
      ) : null}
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
              <Text style={styles.doneTitle}>よくできました! Scenario complete.</Text>
              <Text style={styles.hintText}>
                {added.length
                  ? `${added.length} new flashcard${added.length === 1 ? "" : "s"} added.`
                  : "Its vocabulary is already in your flashcards."}
              </Text>
              <Button title="Review flashcards" onPress={() => router.navigate("/review")} />
              <Button title="Back to scenarios" variant="secondary" onPress={() => router.back()} />
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1 },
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
