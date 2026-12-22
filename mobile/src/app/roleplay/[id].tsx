import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, colors, ErrorMessage, Screen } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { getConversation, type Conversation, type PartnerMessage } from "@/lib/chat";
import { cafeProgress, glAvailable, isCafeScenario } from "@/world/cafe-state";
import { Sideways } from "@/world/sideways";
import { praise } from "@/lib/partner-text";
import { currentGuide, withLineMeanings, type GuideView } from "@/lib/roleplay-guide";
import { speakLearning } from "@/lib/speech";
import { readingToggle, useSubtitles } from "@/lib/subtitles";
import { useProfile } from "@/providers/profile-provider";
import { CafeWorld } from "@/world/cafe/cafe-world";

/** One roleplay session, driven by the scenario's state machine (FR-RP-01, FR-RP-02). */
export default function RoleplayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setConversation] = useState<Conversation | null>(null);
  // The authored meaning goes under each of the partner's lines; any other line is translated once.
  const conversation = useMemo(() => loaded && withLineMeanings(loaded), [loaded]);
  const { profile, update } = useProfile();
  const reading = profile ? readingToggle(profile) : null;
  const showTranslation = profile?.show_translation !== false;
  useSubtitles(conversation, setConversation, showTranslation);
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
  const guide = finished ? null : currentGuide(conversation.transcript);

  const slug = conversation.scenario?.slug;
  const showCafe = isCafeScenario(slug) && !sceneFailed;

  const view = (
    <ConversationView
      conversation={conversation}
      onChange={setConversation}
      showTranslation={showTranslation}
      header={
        guide ? (
          <GuidePanel guide={guide} />
        ) : !finished && lastPartner?.hint ? (
          <View style={styles.hint}>
            <Text style={styles.hintLabel}>Tip</Text>
            <Text style={styles.hintText}>{lastPartner.hint}</Text>
          </View>
        ) : null
      }
      suggestions={
        guide?.examples.length ? (fill) => <SayChips examples={guide.examples} onPick={fill} /> : undefined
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
      baristaLine={lastPartner?.text}
      conversation={view}
      onError={(e) => {
        console.warn("[cafe] 3D café failed, showing the 2D roleplay", e);
        setSceneFailed(true);
      }}
      onLeave={() => router.back()}
      reading={reading}
      onReading={(on) => reading && void update(reading.changes(on)).catch(() => undefined)}
      translation={showTranslation}
      onTranslation={(on) => void update({ show_translation: on }).catch(() => undefined)}
      />
      </Sideways>
    </>
  );
}

/** Guided roleplay (FR-RP-01): the step and its goal. */
function GuidePanel({ guide }: { guide: GuideView }) {
  const final = guide.examples.length === 0;
  return (
    <View style={styles.hint} testID="roleplay-guide">
      <Text style={styles.goal}>
        {final ? guide.goal : `Step ${guide.step} of ${guide.steps}: ${guide.goal}`}
      </Text>
    </View>
  );
}

/** "You could say:" chips: a tap plays the phrase and puts it in the text box. */
function SayChips({ examples, onPick }: { examples: GuideView["examples"]; onPick?: (text: string) => void }) {
  return (
    <View style={styles.say}>
      <Text style={styles.sayLabel}>You could say:</Text>
      <View style={styles.chips}>
        {examples.map((example) => (
          <Pressable
            key={example.text}
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            onPress={() => {
              void speakLearning(example.text);
              onPick?.(example.text);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Say ${example.text}${example.meaning ? `, ${example.meaning}` : ""}`}
          >
            <View style={styles.chipRow}>
              <Ionicons name="volume-medium" size={14} color={colors.primary} />
              <Text style={styles.chipText}>{example.text}</Text>
            </View>
            {example.meaning ? <Text style={styles.chipMeaning}>{example.meaning}</Text> : null}
          </Pressable>
        ))}
      </View>
    </View>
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
  goal: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  say: { gap: 6 },
  sayLabel: { fontSize: 12, fontFamily: fonts.bold, color: colors.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: "100%",
  },
  pressed: { opacity: 0.7 },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  chipText: { fontSize: 15, fontFamily: fonts.bold, color: colors.text },
  chipMeaning: { fontSize: 12, color: colors.muted },
  done: { gap: 10 },
  doneTitle: { fontSize: 17, fontFamily: fonts.bold, color: colors.text },
});
