import { useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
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
import { RecordButton } from "@/components/record-button";
import { colors, ErrorMessage } from "@/components/ui";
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
import { useFeatures } from "@/lib/features";
import { speakJapanese } from "@/lib/speech";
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
        await speakJapanese(reply.text);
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
  const showFurigana = useProfile().profile?.show_furigana ?? true;
  const features = useFeatures();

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

  return (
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
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        renderItem={({ item, index }) =>
          item.role === "user" ? (
            <LearnerBubble message={item} />
          ) : (
            <PartnerBubble
              message={item}
              furigana={showFurigana}
              onWord={confirmAddWord}
              onReport={() => confirmReport(index)}
            />
          )
        }
        ListFooterComponent={
          sending ? (
            <View style={[styles.bubble, styles.partner]}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : undefined
        }
      />
      <View style={styles.bottom}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <ErrorMessage message={error ?? recorder.error} />
        {header}
        {footer ?? (
          <View style={styles.inputRow}>
            {features.speech_input ? (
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
              placeholder={placeholder ?? "日本語で書いてください"}
              placeholderTextColor={colors.muted}
              accessibilityLabel="Message"
              maxLength={300}
              multiline
              editable={!sending}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              onPress={send}
              disabled={sending || !draft.trim()}
              style={({ pressed }) => [
                styles.send,
                (pressed || sending || !draft.trim()) && styles.dimmed,
              ]}
            >
              <Text style={styles.sendText}>Send</Text>
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function LearnerBubble({ message }: { message: LearnerMessage }) {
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
      <View style={[styles.bubble, styles.learner]}>
        <Text style={styles.learnerText}>
          {message.via === "voice" ? "🎤 " : ""}
          {message.text}
        </Text>
      </View>
      <View style={styles.feedback}>
        {errors.length === 0 && hints.length === 0 ? (
          <Text style={styles.feedbackOk}>No grammar issues found</Text>
        ) : null}
        {[...errors, ...hints].map((finding, i) => (
          <FeedbackItem key={i} finding={finding} />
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
            ? message.tokens.map((token, i) =>
                token.addable ? (
                  <Text
                    key={i}
                    style={styles.word}
                    onPress={() => onWord(token)}
                    accessibilityRole="button"
                    accessibilityHint="Adds this word to your flashcards"
                  >
                    {token.surface}
                  </Text>
                ) : (
                  <Text key={i}>{token.surface}</Text>
                ),
              )
            : message.text}
        </Text>
        )}
      </View>
      <View style={styles.partnerMeta}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Listen to this reply"
          onPress={() => void speakJapanese(message.text)}
          hitSlop={8}
        >
          <Text style={styles.listen}>▶ Listen</Text>
        </Pressable>
        <Text style={styles.meta}>Tap a word to save it</Text>
        {!authored ? (
          <Pressable accessibilityRole="button" onPress={onReport} hitSlop={8}>
            <Text style={styles.report}>Report</Text>
          </Pressable>
        ) : null}
      </View>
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
  list: { padding: 16, gap: 14 },
  bubble: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, maxWidth: "85%" },
  learnerGroup: { alignItems: "flex-end", gap: 6 },
  partnerGroup: { alignItems: "flex-start", gap: 4 },
  learner: { backgroundColor: colors.primary },
  partner: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  learnerText: { color: colors.primaryText, fontSize: 17, lineHeight: 24 },
  partnerText: { color: colors.text, fontSize: 17, lineHeight: 26 },
  word: { color: colors.text, textDecorationLine: "underline", textDecorationColor: colors.border },
  partnerMeta: { flexDirection: "row", gap: 16, paddingHorizontal: 4 },
  meta: { fontSize: 12, color: colors.muted },
  report: { fontSize: 12, color: colors.danger, fontWeight: "600" },
  listen: { fontSize: 13, color: colors.primary, fontWeight: "700" },
  feedback: { maxWidth: "85%", gap: 6 },
  feedbackOk: { fontSize: 13, color: colors.muted },
  finding: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 2,
  },
  findingLabel: { fontSize: 12, fontWeight: "700", color: colors.danger },
  findingLabelAi: { color: colors.muted },
  findingFix: { fontSize: 15, color: colors.text },
  strike: { textDecorationLine: "line-through", color: colors.muted },
  findingExplain: { fontSize: 13, color: colors.muted },
  bottom: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    gap: 8,
  },
  notice: { fontSize: 13, color: colors.muted },
  inputRow: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    maxHeight: 120,
    color: colors.text,
  },
  send: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 },
  sendText: { color: colors.primaryText, fontWeight: "600", fontSize: 16 },
  dimmed: { opacity: 0.5 },
});
