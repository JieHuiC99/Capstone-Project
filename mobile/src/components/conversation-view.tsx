import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Fragment, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { FuriganaText } from "@/components/furigana";
import { Lotl } from "@/components/lotl";
import { FadeUp, PressableScale, TypingDots } from "@/components/motion";
import { RecordButton } from "@/components/record-button";
import { VoiceNotice } from "@/components/voice-notice";
import { Backdrop, colors, ErrorMessage } from "@/components/ui";
import { fonts, gradients, palette, shadows } from "@/theme";
import { useApiAudio } from "@/hooks/use-api-audio";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import {
  addWord,
  reportMessage,
  sendMessage,
  type Conversation,
  type Finding,
  type LearnerMessage,
  type Message,
  type PartnerMessage,
  type Token,
} from "@/lib/chat";
import { canSpeak, useFeatures } from "@/lib/features";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { replyPlaceholder, spaceAfter } from "@/lib/partner-text";
import { speakLearning } from "@/lib/speech";
import { replyAudioPath, reportTiming, speakTurn } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";

type Props = {
  conversation: Conversation;
  onChange: (conversation: Conversation) => void;
  /** Shown above the input (e.g. the roleplay hint). */
  header?: ReactNode;
  /** Shown instead of the input once the conversation has finished. */
  footer?: ReactNode;
  placeholder?: string;
};

/**
 * A conversation transcript with an input box, shared by free chat and roleplay.
 * Learner messages show grammar feedback (FR-CHAT-02); partner messages have
 * tappable words (FR-CHAT-03) and a report action (FR-CHAT-04).
 */
export function ConversationView({ conversation, onChange, header, footer, placeholder }: Props) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);
  const recorder = useVoiceRecorder(async (take) => {
    // Called after Stop (or the 15 s limit): send the spoken turn (FR-VOICE-01/02).
    setSending(true);
    try {
      const result = await speakTurn(conversation.id, take.uri);
      onChange(result.conversation);
      const reply = result.messages[result.messages.length - 1];
      // Server audio if this server makes it, otherwise the phone speaks (ADR-006).
      if (features.server_speech && result.attempt.has_audio) {
        await audio.play(replyAudioPath(result.attempt.id));
      } else {
        await speakLearning(reply.text);
      }
      // End of the learner's utterance -> reply starting to play (NFR-PERF-01).
      void reportTiming(result.attempt.id, Date.now() - take.stoppedAt).catch(() => undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  });
  const audio = useApiAudio();
  const { profile } = useProfile();
  const showFurigana = profile?.show_furigana ?? true;
  const features = useFeatures();
  // The microphone only for languages the server can transcribe.
  const micAvailable = canSpeak(features, profile?.target_language ?? "ja");

  /** FR-VOICE-01/02: tap to record, tap to send; the spoken reply plays automatically. */
  async function toggleSpeech() {
    setError(null);
    setNotice(null);
    try {
      await recorder.toggle();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await sendMessage(conversation.id, text);
      setDraft("");
      onChange(result.conversation);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  function confirmAddWord(token: Token) {
    const label = token.reading && token.reading !== token.base
      ? `${token.base} (${token.reading})`
      : token.base;
    Alert.alert("Add to flashcards?", label, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Add",
        onPress: async () => {
          try {
            const result = await addWord(token.base, token.reading);
            setNotice(
              result.created ? `Added ${token.base} to your flashcards.` : `${token.base} is already in your flashcards.`,
            );
          } catch (e) {
            setNotice(errorMessage(e));
          }
        },
      },
    ]);
  }

  function confirmReport(index: number) {
    const submit = async (note: string) => {
      try {
        await reportMessage(conversation.id, index, note);
        setNotice("Thank you. The report was saved for review.");
      } catch (e) {
        setNotice(errorMessage(e));
      }
    };
    Alert.alert("Report this reply", "What is wrong with it?", [
      { text: "Cancel", style: "cancel" },
      { text: "Not natural", onPress: () => submit("not natural") },
      { text: "Wrong Japanese", onPress: () => submit("wrong Japanese") },
    ]);
  }

  const lastLearner = conversation.transcript.reduce((last, m, i) => (m.role === "user" ? i : last), -1);

  return (
    <Backdrop>
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <FlatList
        ref={list}
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={conversation.transcript}
        keyExtractor={(_, index) => String(index)}
        ListHeaderComponent={<VoiceNotice />}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        renderItem={({ item, index }) => (
          <FadeUp>
            {item.role === "user" ? (
              <LearnerBubble message={item} latest={index === lastLearner} />
            ) : (
              <PartnerBubble
                message={item}
                furigana={showFurigana}
                onWord={confirmAddWord}
                onReport={() => confirmReport(index)}
              />
            )}
          </FadeUp>
        )}
        ListFooterComponent={
          sending ? (
            <FadeUp>
              <View style={styles.waitingRow}>
                <Lotl emotion="thinking" size="sm" decorative />
                <View style={[styles.bubble, styles.partner, styles.typing]}>
                  <TypingDots />
                </View>
              </View>
            </FadeUp>
          ) : undefined
        }
      />
      <View style={styles.bottom}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <ErrorMessage message={error ?? recorder.error} />
        {header}
        {footer ?? (
          <View style={styles.inputRow}>
            {micAvailable ? (
              <RecordButton
                compact
                recording={recorder.isRecording}
                busy={recorder.isBusy || (sending && !recorder.isRecording)}
                seconds={recorder.seconds}
                onPress={() => void toggleSpeech()}
              />
            ) : null}
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder={placeholder ?? replyPlaceholder(profile?.target_language)}
              placeholderTextColor={colors.muted}
              accessibilityLabel="Message"
              maxLength={300}
              multiline
              editable={!sending}
            />
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={send}
              disabled={sending || !draft.trim()}
              style={[styles.sendShell, (sending || !draft.trim()) && styles.dimmed]}
            >
              <LinearGradient colors={gradients.primary} style={styles.send}>
                <Ionicons name="arrow-up" size={22} color="#FFFFFF" />
              </LinearGradient>
            </PressableScale>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
    </Backdrop>
  );
}

function LearnerBubble({ message, latest }: { message: LearnerMessage; latest: boolean }) {
  if (message.deleted) {
    return (
      <View style={styles.learnerGroup}>
        <Text style={styles.feedbackOk}>Voice message deleted</Text>
      </View>
    );
  }
  const errors = message.feedback.filter((f) => f.severity === "error");
  const hints = message.feedback.filter((f) => f.severity === "hint");
  return (
    <View style={styles.learnerGroup}>
      <LinearGradient
        colors={gradients.primary}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.bubble, styles.learner]}
      >
        <Text style={styles.learnerText}>
          {message.via === "voice" ? (
            <Ionicons name="mic" size={15} color="#FFFFFF" accessibilityLabel="Spoken" />
          ) : null}
          {message.via === "voice" ? " " : ""}
          {message.text}
        </Text>
      </LinearGradient>
      <View style={styles.feedback}>
        {errors.length === 0 && hints.length === 0 ? (
          <Text style={styles.feedbackOk}>No grammar issues found</Text>
        ) : null}
        {/* Only on the newest message, so Lotl never repeats down the conversation. */}
        {latest && errors.length ? (
          <Lotl emotion="encouraging" size="sm" say={LOTL_LINES.keepGoing} decorative style={styles.coach} />
        ) : null}
        {[...errors, ...hints].map((finding, i) => (
          <FadeUp key={i} index={i + 1}>
            <FeedbackItem finding={finding} />
          </FadeUp>
        ))}
      </View>
    </View>
  );
}

function FeedbackItem({ finding }: { finding: Finding }) {
  const label =
    finding.severity === "hint" ? "Style tip" : finding.source === "llm" ? "AI suggestion" : "Grammar";
  return (
    <View style={styles.finding}>
      <Text style={[styles.findingLabel, finding.source === "llm" && styles.findingLabelAi]}>
        {label}
      </Text>
      {finding.severity === "error" ? (
        <Text style={styles.findingFix}>
          <Text style={styles.strike}>{finding.span}</Text> → {finding.fix}
        </Text>
      ) : null}
      {finding.explain ? <Text style={styles.findingExplain}>{finding.explain}</Text> : null}
    </View>
  );
}

function PartnerBubble({
  message,
  furigana,
  onWord,
  onReport,
}: {
  message: PartnerMessage;
  furigana: boolean;
  onWord: (token: Token) => void;
  onReport: () => void;
}) {
  const authored = message.model === "script";
  return (
    <View style={styles.partnerGroup}>
      <View style={[styles.bubble, styles.partner]}>
        {furigana && message.tokens?.length ? (
          <FuriganaText tokens={message.tokens} onWord={onWord} />
        ) : (
        <Text style={styles.partnerText}>
          {message.tokens?.length
            ? message.tokens.map((token, i, all) => (
              <Fragment key={i}>
                {token.addable ? (
                  <Text
                    style={styles.word}
                    onPress={() => onWord(token)}
                    accessibilityRole="button"
                    accessibilityHint="Adds this word to your flashcards"
                  >
                    {token.surface}
                  </Text>
                ) : (
                  <Text>{token.surface}</Text>
                )}
                {spaceAfter(all, i) ? " " : null}
              </Fragment>
            ))
            : message.text}
        </Text>
        )}
      </View>
      <View style={styles.partnerMeta}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Listen to this reply"
          onPress={() => void speakLearning(message.text)}
          hitSlop={8}
        >
          <View style={styles.listenPill}>
            <Ionicons name="volume-high" size={14} color={palette.roseDeep} />
            <Text style={styles.listen}>Listen</Text>
          </View>
        </Pressable>
        <Text style={styles.meta}>Tap a word to save it</Text>
        {!authored ? (
          <Pressable accessibilityRole="button" onPress={onReport} hitSlop={8}>
            <Text style={styles.report}>Report</Text>
          </Pressable>
        ) : null}
      </View>
      {message.targets_used?.length ? (
        <View style={styles.practising} accessibilityLabel={`Practising: ${message.targets_used.join(", ")}`}>
          <Ionicons name="refresh-circle-outline" size={15} color={palette.turquoiseDeep} />
          <Text style={styles.practisingText}>Practising: {message.targets_used.join("、")}</Text>
        </View>
      ) : null}
      {message.vocabulary_added?.length ? (
        <Text style={styles.notice}>
          New flashcards: {message.vocabulary_added.join("、")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" },
  bubble: { borderRadius: 20, paddingHorizontal: 15, paddingVertical: 11, maxWidth: "85%" },
  learnerGroup: { alignItems: "flex-end", gap: 6 },
  partnerGroup: { alignItems: "flex-start", gap: 6 },
  learner: { borderBottomRightRadius: 6 },
  partner: {
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
    borderBottomLeftRadius: 6,
    ...shadows.card,
  },
  typing: { paddingVertical: 8 },
  waitingRow: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  coach: { alignSelf: "flex-end" },
  learnerText: { color: "#FFFFFF", fontSize: 17, lineHeight: 24 },
  partnerText: { color: palette.ink, fontSize: 17, lineHeight: 26 },
  word: { color: palette.ink, textDecorationLine: "underline", textDecorationColor: palette.blush },
  partnerMeta: { flexDirection: "row", gap: 14, paddingHorizontal: 4, alignItems: "center" },
  meta: { fontSize: 12, color: palette.muted, fontFamily: fonts.medium },
  report: { fontSize: 12, color: palette.danger, fontFamily: fonts.bold },
  listenPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: palette.roseSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  listen: { fontSize: 13, color: palette.roseDeep, fontFamily: fonts.bold },
  feedback: { maxWidth: "85%", gap: 6 },
  feedbackOk: { fontSize: 13, color: palette.turquoiseDeep, fontFamily: fonts.semibold },
  finding: {
    backgroundColor: palette.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line,
    borderLeftWidth: 4,
    borderLeftColor: palette.danger,
    padding: 10,
    gap: 2,
  },
  findingLabel: { fontSize: 11, fontFamily: fonts.black, letterSpacing: 0.8, color: palette.danger, textTransform: "uppercase" },
  findingLabelAi: { color: palette.muted },
  findingFix: { fontSize: 15, color: palette.ink },
  strike: { textDecorationLine: "line-through", color: palette.muted },
  findingExplain: { fontSize: 13, color: palette.muted },
  bottom: {
    borderTopWidth: 1,
    borderTopColor: palette.line,
    backgroundColor: "rgba(255,255,255,0.92)",
    padding: 12,
    gap: 8,
  },
  practising: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.turquoiseSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  practisingText: { fontSize: 12, color: palette.turquoiseDeep, fontFamily: fonts.bold },
  notice: { fontSize: 13, color: palette.turquoiseDeep, fontFamily: fonts.semibold },
  inputRow: { flexDirection: "row", gap: 8, alignItems: "flex-end", width: "100%", maxWidth: 720, alignSelf: "center" },
  input: {
    flex: 1,
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 16,
    maxHeight: 120,
    color: palette.ink,
  },
  sendShell: { borderRadius: 24 },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  dimmed: { opacity: 0.45 },
});
