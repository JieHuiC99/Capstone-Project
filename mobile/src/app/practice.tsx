import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, ErrorMessage, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { startVoicePractice, type Conversation } from "@/lib/chat";
import { canSpeak, useFeatures } from "@/lib/features";
import { stopSpeaking } from "@/lib/speech";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette } from "@/theme";

/**
 * Speaking practice (FR-VOICE-07): a spoken conversation with Lotl. Lotl asks a question at the
 * learner's level and says it aloud; the learner answers into the microphone; each answer gets
 * grammar feedback and a reply that Lotl also says aloud. Scored reading of set sentences
 * (FR-VOICE-03/04) lives in Shadowing since Read aloud was removed (7 Dec).
 */
export default function PracticeScreen() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const features = useFeatures();
  const language = useProfile().profile?.target_language ?? "ja";

  useEffect(() => {
    let active = true;
    setError(null);
    setConversation(null);
    startVoicePractice()
      .then((created) => active && setConversation(created))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
      void stopSpeaking();
    };
  }, [attempt]);

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} />
        <Button title="Try again" onPress={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  }
  if (!conversation) return <CenteredLoading label="Lotl is thinking of a question…" />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See a summary of this practice"
                onPress={() => router.push(`/summary/${conversation.id}` as Href)}
                hitSlop={8}
                style={styles.headerButton}
              >
                <Ionicons name="stats-chart-outline" size={20} color={palette.roseDeep} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New question"
                onPress={() => setAttempt((n) => n + 1)}
                hitSlop={8}
                style={styles.headerButton}
              >
                <Ionicons name="refresh" size={20} color={palette.roseDeep} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ConversationView
        conversation={conversation}
        onChange={setConversation}
        voiceFirst
        header={
          !features.loaded ? null : canSpeak(features, language) ? (
            <Text style={styles.tip}>Answer Lotl out loud. Tap the mic, speak, then tap again.</Text>
          ) : (
            <Text style={styles.tip}>
              Speaking isn&apos;t available for this language on this server, so type your answer.
            </Text>
          )
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: "row", gap: 6, alignItems: "center" },
  headerButton: { padding: 6 },
  tip: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center" },
});
