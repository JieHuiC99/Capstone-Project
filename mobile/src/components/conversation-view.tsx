import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionSheet, type SheetAction } from "@/components/action-sheet";
import { FuriganaText } from "@/components/furigana";
import { Lotl } from "@/components/lotl";
import { FadeUp, PressableScale, TypingDots } from "@/components/motion";
import { NativeTip } from "@/components/native-tip";
import { RecordButton } from "@/components/record-button";
import { SayItAgain } from "@/components/say-it-again";
import { TurnFeedback } from "@/components/turn-feedback";
import { VoiceNotice } from "@/components/voice-notice";
import { Backdrop, colors, ErrorMessage } from "@/components/ui";
import { fonts, gradients, palette, shadows } from "@/theme";
import { useApiAudio } from "@/hooks/use-api-audio";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage, isTimeout } from "@/lib/api";
import {
  addWord,
  getConversation,
  hasTurn,
  newTurnId,
  reportMessage,
  sendMessage,
  type Conversation,
  type LearnerMessage,
  type Message,
  type PartnerMessage,
  type Token,
} from "@/lib/chat";
import { canSpeak, useFeatures } from "@/lib/features";
import { replyPlaceholder, romanizedLine, spaceAfter } from "@/lib/partner-text";
import { LANGUAGE_NAMES, speakLearning, stopSpeaking } from "@/lib/speech";
import { addWordPrompt, levelTag } from "@/lib/turn-feedback";
import { replyAudioPath, reportTiming, speakTurn } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";
import { showReadings, showRomanLine } from "@/lib/languages";

type Props = {
  conversation: Conversation;
  onChange: (conversation: Conversation) => void;
  /** Shown above the input (e.g. the roleplay hint). */
  header?: ReactNode;
  /** Shown instead of the input once the conversation has finished. */
  footer?: ReactNode;
  placeholder?: string;
  /**
   * Speaking practice (FR-VOICE-07): a large microphone instead of the text box (typing stays
   * one tap away), and Lotl reads its opening question and every reply aloud.
   */
  voiceFirst?: boolean;
  /** FR-CHAT-11: show the translation under Lotl's lines (Talk's subtitle switch). */
  showTranslation?: boolean;
  /** Guided mode (14 Dec): shown above the input; `fill` puts a reply in the text box. */
  suggestions?: (fill: (text: string) => void) => ReactNode;
};

/**
 * A conversation transcript with an input box, shared by free chat and roleplay.
 * Learner messages show grammar feedback (FR-CHAT-02); partner messages have
 * tappable words (FR-CHAT-03) and a report action (FR-CHAT-04).
 */
export function ConversationView({
  conversation,
  onChange,
  header,
  footer,
  placeholder,
  voiceFirst = false,
  showTranslation = true,
  suggestions,
}: Props) {
  const insets = useSafeAreaInsets();
  const [typing, setTyping] = useState(false);
  const spokeOpener = useRef<number | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ title: string; body?: ReactNode; actions?: SheetAction[] } | null>(null);
  const list = useRef<FlatList<Message>>(null);
  // The id of the send in progress; a retry of the same text reuses it, so the server can
  // recognise a turn it already saved after the app gave up waiting (FR-CHAT-01).
  const pending = useRef<{ key: string; id: string } | null>(null);

  function turnIdFor(key: string): string {
    if (pending.current?.key !== key) pending.current = { key, id: newTurnId() };
    return pending.current.id;
  }

  /**
   * After a timeout the turn may still have been saved: fetch the conversation and show it if
   * so. Returns whether it was found; otherwise the next try reuses the same id.
   */
  async function recoverTurn(turnId: string): Promise<boolean> {
    try {
      const latest = await getConversation(conversation.id);
      if (hasTurn(latest, turnId)) {
        onChange(latest);
        pending.current = null;
        return true;
      }
    } catch {
      // still unreachable: fall through to the retry message
    }
    setError("Lotl is taking longer than usual. Try again: your message will not be sent twice.");
    return false;
  }

  async function speakReply(text: string) {
    const spoken = await speakLearning(text);
    if (!spoken) setNotice(`This device has no ${languageName} voice, so replies are shown as text only.`);
  }

  const recorder = useVoiceRecorder(async (take) => {
    // Called after Stop (or the 15 s limit): send the spoken turn (FR-VOICE-01/02).
    setSending(true);
    const turnId = turnIdFor(`voice:${take.uri}`);
    try {
      const result = await speakTurn(conversation.id, take.uri, turnId);
      pending.current = null;
      onChange(result.conversation);
      const reply = result.messages[result.messages.length - 1];
      // Server audio if this server makes it, otherwise the phone speaks (ADR-006).
      if (features.server_speech && result.attempt?.has_audio) {
        await audio.play(replyAudioPath(result.attempt.id));
      } else {
        await speakReply(reply.text);
      }
      // End of the learner's utterance -> reply starting to play (NFR-PERF-01).
      if (result.attempt) {
        void reportTiming(result.attempt.id, Date.now() - take.stoppedAt).catch(() => undefined);
      }
    } catch (e) {
      if (isTimeout(e)) await recoverTurn(turnId);
      else setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  });
  const audio = useApiAudio();
  const { profile } = useProfile();
  const showFurigana = showReadings(profile);
  const showRoman = showRomanLine(profile);
  const languageName = LANGUAGE_NAMES[profile?.target_language ?? "ja"] ?? "this language";
  const features = useFeatures();
  // The microphone only for languages the server can transcribe.
  const micAvailable = canSpeak(features, profile?.target_language ?? "ja");

  /** FR-VOICE-01/02: tap to record, tap to send; the spoken reply plays automatically. */
  // FR-VOICE-07: Lotl's opening question is read aloud as soon as the practice opens.
  useEffect(() => {
    const [first] = conversation.transcript;
    if (!voiceFirst || spokeOpener.current === conversation.id) return;
    if (conversation.transcript.length !== 1 || first?.role !== "assistant") return;
    spokeOpener.current = conversation.id;
    void speakReply(first.text);
    // speakReply only depends on the language name, which is fixed for this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceFirst, conversation.id, conversation.transcript]);

  async function toggleSpeech() {
    setError(null);
    setNotice(null);
    if (!recorder.isRecording) void stopSpeaking(); // don't record Lotl's own voice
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
    const turnId = turnIdFor(`text:${text}`);
    try {
      const result = await sendMessage(conversation.id, text, turnId);
      pending.current = null;
      setDraft("");
      onChange(result.conversation);
      if (voiceFirst) {
        const reply = result.messages[result.messages.length - 1];
        if (reply?.role === "assistant") void speakReply(reply.text);
      }
    } catch (e) {
      if (isTimeout(e)) {
        if (await recoverTurn(turnId)) setDraft("");
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setSending(false);
    }
  }

  // A sheet rather than Alert.alert, which does nothing in a web browser (hosted demo).
  function confirmAddWord(token: Token) {
    const add = async () => {
      setSheet(null);
      try {
        const result = await addWord(token.base, token.reading);
        setNotice(
          result.created ? `Added ${token.base} to your flashcards.` : `${token.base} is already in your flashcards.`,
        );
      } catch (e) {
        setNotice(errorMessage(e));
      }
    };
    setSheet({
      title: token.level ? "A word above your level" : "Add to flashcards?",
      body: addWordPrompt(token),
      actions: [
        { label: "Add to my cards", onPress: () => void add(), variant: "primary", icon: "add-circle-outline" },
        { label: "Listen", onPress: () => void speakReply(token.surface), icon: "volume-high" },
      ],
    });
  }

  function confirmReport(index: number) {
    const submit = async (note: string) => {
      setSheet(null);
      try {
        await reportMessage(conversation.id, index, note);
        setNotice("Thank you. The report was saved for review.");
      } catch (e) {
        setNotice(errorMessage(e));
      }
    };
    setSheet({
      title: "Report this reply",
      body: "What is wrong with it? Reports are kept to improve Lotl's replies.",
      actions: [
        { label: "Not natural", onPress: () => void submit("not natural") },
        { label: `Wrong ${languageName}`, onPress: () => void submit(`wrong ${languageName}`) },
        { label: "Too hard for my level", onPress: () => void submit("too hard for my level") },
      ],
    });
  }

  function explainLevel(message: PartnerMessage) {
    const tag = levelTag(message);
    if (tag) setSheet({ title: tag.title, body: tag.explain });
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
              <LearnerBubble
                message={item}
                latest={index === lastLearner}
                // FR-VOICE-08: on the newest message only, so one recorder is on screen.
                repeat={micAvailable && index === lastLearner && !sending ? conversation.id : null}
              />
            ) : (
              <PartnerBubble
                message={item}
                furigana={showFurigana}
                roman={showRoman}
                translation={showTranslation}
                onWord={confirmAddWord}
                onReport={() => confirmReport(index)}
                onListen={() => void speakReply(item.text)}
                onLevel={() => explainLevel(item)}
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
      <View style={[styles.bottom, { paddingBottom: 12 + insets.bottom }]}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {!footer && !(voiceFirst && micAvailable && !typing) ? (
          <NativeTip
            language={profile?.target_language ?? "ja"}
            languageName={languageName}
            used={conversation.transcript.some((m) => m.role === "user" && Boolean(m.original))}
          />
        ) : null}
        <ErrorMessage message={error ?? recorder.error} />
        {header}
        {suggestions && !footer ? suggestions((text) => { setDraft(text); setTyping(true); }) : null}
        {footer ??
          (voiceFirst && micAvailable && !typing ? (
            <View style={styles.voiceFooter}>
              <RecordButton
                recording={recorder.isRecording}
                busy={recorder.isBusy || (sending && !recorder.isRecording)}
                seconds={recorder.seconds}
                level={recorder.level}
                onPress={() => void toggleSpeech()}
              />
              <Pressable accessibilityRole="button" onPress={() => setTyping(true)} hitSlop={8}>
                <Text style={styles.switchMode}>Type instead</Text>
              </Pressable>
            </View>
          ) : (
          <View style={styles.inputRow}>
            {micAvailable ? (
              <RecordButton
                compact
                recording={recorder.isRecording}
                busy={recorder.isBusy || (sending && !recorder.isRecording)}
                seconds={recorder.seconds}
                level={recorder.level}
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
              // Enter sends (as in other chat apps); Shift+Enter starts a new line. On a phone the
              // keyboard's own return key keeps adding lines and the arrow button sends.
              onKeyPress={(e) => {
                const key = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                if (Platform.OS === "web" && key.key === "Enter" && !key.shiftKey) {
                  e.preventDefault();
                  if (!sending && draft.trim()) send();
                }
              }}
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
          ))}
        {voiceFirst && micAvailable && typing && !footer ? (
          <Pressable accessibilityRole="button" onPress={() => setTyping(false)} hitSlop={8}>
            <Text style={styles.switchMode}>Speak instead</Text>
          </Pressable>
        ) : null}
      </View>
    </KeyboardAvoidingView>
    <ActionSheet
      visible={sheet !== null}
      title={sheet?.title ?? ""}
      body={sheet?.body}
      actions={sheet?.actions}
      onClose={() => setSheet(null)}
    />
    </Backdrop>
  );
}

function LearnerBubble({
  message,
  latest,
  repeat,
}: {
  message: LearnerMessage;
  latest: boolean;
  /** The conversation id when "Say it again" is offered under this message. */
  repeat: number | null;
}) {
  if (message.deleted) {
    return (
      <View style={styles.learnerGroup}>
        <Text style={styles.feedbackOk}>Voice message deleted</Text>
      </View>
    );
  }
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
      {message.original ? (
        <Text style={styles.original} testID="original-text">
          You wrote: “{message.original}”
        </Text>
      ) : null}
      <TurnFeedback message={message} latest={latest}>
        {repeat !== null ? <SayItAgain conversationId={repeat} message={message} /> : null}
      </TurnFeedback>
    </View>
  );
}

function PartnerBubble({
  message,
  furigana,
  roman,
  translation,
  onWord,
  onReport,
  onListen,
  onLevel,
}: {
  message: PartnerMessage;
  furigana: boolean;
  /** FR-UI-01: show the reply in romaji / romaja under the text. */
  roman: boolean;
  translation: boolean;
  onWord: (token: Token) => void;
  onReport: () => void;
  onListen: () => void;
  onLevel: () => void;
}) {
  const authored = message.model === "script";
  const tag = levelTag(message);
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
                {token.addable || token.level ? (
                  <Text
                    style={[styles.word, token.level ? styles.aboveLevel : null]}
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
        {roman && romanizedLine(message.tokens) ? (
          <Text style={styles.roman}>{romanizedLine(message.tokens)}</Text>
        ) : null}
        {translation && message.translation ? <Text style={styles.translation}>{message.translation}</Text> : null}
      </View>
      <View style={styles.partnerMeta}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Listen to this reply"
          onPress={onListen}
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
      {tag ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tag.label}. Why?`}
          onPress={onLevel}
          hitSlop={6}
          style={styles.levelTag}
        >
          <Ionicons name="school-outline" size={14} color={palette.warn} />
          <Text style={styles.levelTagText}>{tag.label}</Text>
          <Ionicons name="help-circle-outline" size={14} color={palette.warn} />
        </Pressable>
      ) : null}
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
  aboveLevel: {
    textDecorationStyle: "dotted",
    textDecorationColor: palette.warn,
    backgroundColor: palette.sunSoft,
  },
  levelTag: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.warnSoft,
    borderWidth: 1,
    borderColor: palette.warnLine,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  levelTagText: { fontSize: 12, color: palette.warn, fontFamily: fonts.bold, flexShrink: 1 },
  partnerMeta: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6, paddingHorizontal: 4, alignItems: "center" },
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
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.turquoiseSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  practisingText: { fontSize: 12, color: palette.turquoiseDeep, fontFamily: fonts.bold, flexShrink: 1 },
  notice: { fontSize: 13, color: palette.turquoiseDeep, fontFamily: fonts.semibold },
  voiceFooter: { alignItems: "center", gap: 4 },
  original: { alignSelf: "flex-end", maxWidth: "85%", fontFamily: fonts.medium, fontSize: 12, color: colors.muted, textAlign: "right" },
  switchMode: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep, textAlign: "center", paddingVertical: 4 },
  roman: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: palette.turquoiseDeep, marginTop: 4 },
  translation: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.muted, marginTop: 4 },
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
