import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { VoiceCall } from "@/components/voice-call";
import { useLayout } from "@/hooks/use-layout";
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
 *
 * 8 Dec (supervisor feedback): a hands-free voice call (`VoiceCall`): Lotl talks, the microphone
 * opens by itself, a pause ends the learner's turn. Laptop: the call on the left and the chat
 * transcript on the right. Phone: the call fills the screen; Transcript or Type instead opens the
 * chat. Without speech input for the language, the typed chat is shown as before.
 */
export default function PracticeScreen() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const features = useFeatures();
  const language = useProfile().profile?.target_language ?? "ja";
  const { wide } = useLayout();
  const [chatOpen, setChatOpen] = useState(false); // phone: the transcript instead of the call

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
      {!features.loaded ? (
        <CenteredLoading label="Getting the microphone ready…" />
      ) : !canSpeak(features, language) ? (
        <ConversationView
          conversation={conversation}
          onChange={setConversation}
          voiceFirst
          header={
            <Text style={styles.tip}>
              {features.speech_input
                ? "Speech recognition doesn't cover this language yet, so type your answer for now."
                : "Speech recognition is switched off on this server, so type your answer for now."}
            </Text>
          }
        />
      ) : wide ? (
        <View style={styles.split}>
          <View style={styles.callPane}>
            <VoiceCall conversation={conversation} onChange={setConversation} />
          </View>
          <View style={styles.chatPane}>
            <ConversationView conversation={conversation} onChange={setConversation} />
          </View>
        </View>
      ) : chatOpen ? (
        <ConversationView
          conversation={conversation}
          onChange={setConversation}
          header={
            <Pressable accessibilityRole="button" onPress={() => setChatOpen(false)} style={styles.back}>
              <Ionicons name="call" size={16} color={palette.roseDeep} />
              <Text style={styles.backText}>Back to the voice call</Text>
            </Pressable>
          }
        />
      ) : (
        <VoiceCall
          conversation={conversation}
          onChange={setConversation}
          onShowTranscript={() => setChatOpen(true)}
          onTypeInstead={() => setChatOpen(true)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: "row", gap: 6, alignItems: "center" },
  headerButton: { padding: 6 },
  tip: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center" },
  split: { flex: 1, flexDirection: "row" },
  callPane: { flex: 1, borderRightWidth: 1, borderRightColor: palette.line },
  chatPane: { flex: 1.15 },
  back: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 4 },
  backText: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep },
});
