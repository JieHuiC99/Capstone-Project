import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ChatsDrawer } from "@/components/chats-drawer";
import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, Chip, ErrorMessage, Screen, Segmented } from "@/components/ui";
import { VoiceCall } from "@/components/voice-call";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { getConversation, startChat, startVoicePractice, type Conversation } from "@/lib/chat";
import { takeOpenChatRequest } from "@/lib/saved-chats";
import { canSpeak, useFeatures } from "@/lib/features";
import { chatPlaceholder } from "@/lib/partner-text";
import { stopSpeaking } from "@/lib/speech";
import { ReplySuggestions, useGuided } from "@/components/reply-suggestions";
import { readingToggle, useSubtitles } from "@/lib/subtitles";
import { initialMode, MODE_KEY, type TalkMode } from "@/lib/talk-mode";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette } from "@/theme";


/**
 * Talk with Lotl (9 Dec feedback: chat and speaking practice are one feature). The learner picks
 * Voice or Type at the top and can switch at any time without losing the conversation:
 * - Voice (FR-VOICE-07): Lotl says each line aloud; press and hold to answer. Laptop: the call
 *   beside the transcript. Phone: the call fills the screen, the transcript is one tap away.
 * - Type (FR-CHAT-01..04): the chat with grammar feedback and tappable words.
 * Subtitle switches (FR-CHAT-11): Translation, and the reading (romaji / romanization / pinyin).
 * Without speech input for the course, Voice shows the typed chat with a note.
 */
export default function TalkScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const { profile, update } = useProfile();
  const features = useFeatures();
  const { wide } = useLayout();
  const [mode, setMode] = useState<TalkMode | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fresh, setFresh] = useState(false);
  const [guided, setGuided] = useGuided();
  const [topic, setTopic] = useState<string | undefined>(undefined); // chosen by the learner
  const [transcriptOpen, setTranscriptOpen] = useState(false); // phone, voice mode
  const [chatsOpen, setChatsOpen] = useState(false); // the "Your chats" drawer

  // Open in the mode from the link, else the learner's last choice.
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(MODE_KEY)
      .catch(() => null)
      .then((saved) => active && setMode((m) => m ?? initialMode(params.mode, saved)));
    return () => {
      active = false;
    };
  }, [params.mode]);

  // Load once per attempt: Voice opens with Lotl's question, Type reopens the latest chat.
  useEffect(() => {
    if (!mode) return;
    let active = true;
    setError(null);
    const load = mode === "voice" ? startVoicePractice(topic) : startChat({ fresh });
    load
      .then((c) => active && !chosenFromList.current && setConversation(c))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
    // Switching mode keeps the conversation; only a new attempt loads another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, mode === null]);

  useEffect(() => () => void stopSpeaking(), []);

  // FR-CHAT-12: open one of the learner's earlier chats in place.
  const chosenFromList = useRef(false);
  function openSaved(id: number) {
    chosenFromList.current = true;
    void stopSpeaking();
    setTranscriptOpen(false);
    setChatsOpen(false);
    setConversation(null);
    getConversation(id)
      .then((c) => {
        setMode(c.mode === "voice" ? "voice" : "type");
        setConversation(c);
      })
      .catch((e) => setError(errorMessage(e)));
  }
  // The older "Your chats" screen still hands its pick over when it closes.
  useFocusEffect(
    useCallback(() => {
      const id = takeOpenChatRequest();
      if (id !== null) openSaved(id);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const showTranslation = profile?.show_translation !== false;
  useSubtitles(conversation, setConversation, showTranslation);

  function choose(next: TalkMode) {
    if (next === mode) return;
    void stopSpeaking();
    setTranscriptOpen(false);
    setMode(next);
    void AsyncStorage.setItem(MODE_KEY, next).catch(() => undefined);
  }

  /** A new spoken practice on the topic the learner picked. */
  function pickTopic(key: string) {
    void stopSpeaking();
    chosenFromList.current = false;
    setTopic(key);
    setConversation(null);
    setAttempt((n) => n + 1);
  }

  function startNew() {
    setChatsOpen(false);
    void stopSpeaking();
    chosenFromList.current = false;
    setConversation(null);
    setFresh(true);
    setAttempt((n) => n + 1);
  }

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} />
        <Button title="Try again" onPress={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  }
  if (!mode || !conversation || !profile) {
    return <CenteredLoading label={mode === "voice" ? "Lotl is thinking of a question…" : "Opening your conversation…"} />;
  }

  const reading = readingToggle(profile);
  const showReading = reading?.on ?? false;
  const speakable = canSpeak(features, profile.target_language);

  const topBar = (
    <View style={styles.top}>
      <View style={styles.segment}>
        <Segmented
          options={[
            { value: "voice" as const, label: "🎤 Voice" },
            { value: "type" as const, label: "⌨️ Type" },
          ]}
          value={mode}
          onChange={choose}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipScroll}>
        <Chip
          label="Translation"
          icon={showTranslation ? "eye" : "eye-off"}
          selected={showTranslation}
          onPress={() => void update({ show_translation: !showTranslation }).catch(() => undefined)}
        />
        <Chip
          label="Guided"
          icon="school-outline"
          selected={guided}
          onPress={() => setGuided(!guided)}
        />
        {reading ? (
          <Chip
            label={reading.label}
            icon="text"
            tone="turquoise"
            selected={reading.on}
            onPress={() => void update(reading.changes(!reading.on)).catch(() => undefined)}
          />
        ) : null}
      </ScrollView>
    </View>
  );

  const chat = (header?: ReactNode) => (
    <ConversationView
      conversation={conversation}
      onChange={setConversation}
      placeholder={chatPlaceholder(profile.target_language)}
      showTranslation={showTranslation}
      header={header}
      suggestions={
        guided ? (fill) => <ReplySuggestions conversation={conversation} showReading={showReading} onPick={fill} /> : undefined
      }
    />
  );

  let body: ReactNode;
  if (mode === "type") {
    body = chat();
  } else if (!features.loaded) {
    body = <CenteredLoading label="Getting the microphone ready…" />;
  } else if (!speakable) {
    body = chat(
      <Text style={styles.tip}>
        {features.speech_input
          ? "Speech recognition doesn't cover this language yet, so type your answer for now."
          : "Speech recognition is switched off on this server, so type your answer for now."}
      </Text>,
    );
  } else if (wide) {
    body = (
      <View style={styles.split}>
        <View style={styles.callPane}>
          <VoiceCall
            conversation={conversation}
            onChange={setConversation}
            showTranslation={showTranslation}
            showReading={showReading}
            onTopic={pickTopic}
            guided={guided}
          />
        </View>
        <View style={styles.chatPane}>{chat()}</View>
      </View>
    );
  } else if (transcriptOpen) {
    body = chat(
      <Pressable accessibilityRole="button" onPress={() => setTranscriptOpen(false)} style={styles.back}>
        <Ionicons name="call" size={16} color={palette.roseDeep} />
        <Text style={styles.backText}>Back to the voice call</Text>
      </Pressable>,
    );
  } else {
    body = (
      <VoiceCall
        conversation={conversation}
        onChange={setConversation}
        showTranslation={showTranslation}
        showReading={showReading}
        onTopic={pickTopic}
        guided={guided}
        onShowTranscript={() => setTranscriptOpen(true)}
        onTypeInstead={() => choose("type")}
      />
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Talk with Lotl",
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Your chats"
                onPress={() => setChatsOpen(true)}
                hitSlop={8}
                style={styles.headerButton}
                testID="open-saved-chats"
              >
                <Ionicons name="menu" size={25} color={palette.roseDeep} />
              </Pressable>
              {/* FR-CHAT-10: the recap of this conversation: mistakes, better wording, next step. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Recap of this conversation"
                onPress={() => router.push(`/summary/${conversation.id}` as Href)}
                hitSlop={8}
                style={styles.headerButton}
              >
                <Ionicons name="reader-outline" size={22} color={palette.roseDeep} />
              </Pressable>
            </View>
          ),
        }}
      />
      <View style={styles.root}>
        {topBar}
        <View style={styles.body}>{body}</View>
      </View>
      <ChatsDrawer
        visible={chatsOpen}
        currentId={conversation.id}
        onClose={() => setChatsOpen(false)}
        onOpen={openSaved}
        onNew={startNew}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  body: { flex: 1, minHeight: 0 },
  top: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
    backgroundColor: palette.paper,
  },
  segment: { width: 240, maxWidth: "100%" },
  chips: { flexDirection: "row", gap: 8, paddingHorizontal: 4, alignItems: "center" },
  chipScroll: { flexGrow: 0, maxWidth: "100%" },
  headerActions: { flexDirection: "row", gap: 2, alignItems: "center" },
  headerButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  tip: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center" },
  split: { flex: 1, flexDirection: "row", minHeight: 0 },
  callPane: { flex: 1, minWidth: 0, overflow: "hidden", borderRightWidth: 1, borderRightColor: palette.line },
  chatPane: { flex: 1.15, minWidth: 0, overflow: "hidden" },
  back: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 4 },
  backText: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep },
});
