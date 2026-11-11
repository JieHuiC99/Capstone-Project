import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, colors, ErrorMessage, Screen } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { getConversation, type Conversation, type PartnerMessage } from "@/lib/chat";

/** One roleplay session, driven by the scenario's state machine (FR-RP-01, FR-RP-02). */
export default function RoleplayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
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
