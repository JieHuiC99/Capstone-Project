import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { ErrorMessage } from "@/components/ui";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage, isTimeout } from "@/lib/api";
import { ReplySuggestions } from "@/components/reply-suggestions";
import { getConversation, hasTurn, newTurnId, TALK_TOPICS, type Conversation, type PartnerMessage } from "@/lib/chat";
import { HEARD_LEVEL } from "@/lib/mic-level";
import { romanizedLine } from "@/lib/partner-text";
import { speakLearning, stopSpeaking } from "@/lib/speech";
import { speakTurn } from "@/lib/voice";
import { fonts, palette, shadows } from "@/theme";

/**
 * FR-VOICE-07: Talk with Lotl by voice, like a call with a tutor. Lotl says its line aloud; the
 * learner presses and holds the button (or Space on a laptop) while answering and releases it to
 * send (9 Dec feedback: push-to-talk, the microphone never opens by itself). Lotl answers aloud
 * and waits for the next hold. The orb shows who is talking.
 */
export type CallPhase = "ready" | "lotl" | "turn" | "listening" | "thinking" | "paused";

/** A hold shorter than this is treated as a slip, not an answer. */
export const MIN_HOLD_MS = 400;

/**
 * Pure helper (tested): whether a released hold is sent as an answer. It needs some sound above
 * the speech threshold and a hold long enough to say something.
 */
export function holdOutcome(heldMs: number, heardSpeech: boolean): "send" | "too-short" | "silent" {
  if (heldMs < MIN_HOLD_MS) return "too-short";
  return heardSpeech ? "send" : "silent";
}

/** A press shorter than this is a tap: listening carries on until the next tap. */
export const TAP_MS = 350;

/**
 * Pure helper (tested): what letting go of the button does (13 Dec, phones). A long hold sends on
 * release; a quick tap, or a release before the microphone had opened (the browser's permission
 * prompt took the touch), switches to tap mode, where the next tap sends.
 */
export function releaseAction(heldMs: number, micOpen: boolean): "send" | "tap-mode" {
  return heldMs < TAP_MS || !micOpen ? "tap-mode" : "send";
}

/**
 * Pure helper (tested): the orb diameter for a window height, so the whole call fits on a laptop
 * (12 Dec: elements were cut off at 1366x768) and stays generous on tall screens.
 */
export function orbSize(windowHeight: number): number {
  return Math.round(Math.min(150, Math.max(90, windowHeight * 0.14)));
}

/** Below this window height the call uses tighter spacing. */
export const COMPACT_HEIGHT = 820;

/** Phases in which holding the button starts the learner's answer (holding cuts Lotl off). */
export function canHold(phase: CallPhase): boolean {
  return phase === "turn" || phase === "lotl";
}

const LABEL: Record<CallPhase, string> = {
  ready: "Tap Start and Lotl will ask you a question",
  lotl: "Lotl is speaking…",
  turn: "Your turn: hold the button (or tap it) and speak",
  listening: "Listening… release to send",
  thinking: "Lotl is thinking…",
  paused: "Paused",
};

const NOTICE = {
  "too-short": "Keep holding while you speak, then let go.",
  silent: "I didn't hear anything. Hold the button and speak a little louder.",
} as const;

/** Web: no scrolling, text selection or callout starting on the hold button. */
const NO_TOUCH_GESTURES = (Platform.OS === "web"
  ? { touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }
  : {}) as object;

/** A glowing orb: it ripples while Lotl talks, follows your voice while you talk, breathes otherwise. */
export function VoiceOrb({ phase, level, size = 150 }: { phase: CallPhase; level: number; size?: number }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);
  const mic = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(pulse);
    if (reduced) {
      pulse.value = 0;
      return;
    }
    if (phase === "lotl") {
      // An uneven rhythm reads as speech rather than a metronome.
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }),
          withTiming(0.35, { duration: 140 }),
          withTiming(0.8, { duration: 160 }),
          withTiming(0.1, { duration: 220, easing: Easing.in(Easing.quad) }),
        ),
        -1,
      );
    } else if (phase === "thinking") {
      pulse.value = withRepeat(withTiming(0.5, { duration: 700, easing: Easing.inOut(Easing.sin) }), -1, true);
    } else {
      pulse.value = withRepeat(withTiming(0.25, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true);
    }
  }, [phase, reduced, pulse]);

  useEffect(() => {
    mic.value = withTiming(phase === "listening" ? level : 0, { duration: 90 });
  }, [phase, level, mic]);

  const core = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.1 * pulse.value + 0.35 * mic.value }],
  }));
  const ring1 = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.4 * Math.max(pulse.value, mic.value),
    transform: [{ scale: 1.18 + 0.25 * pulse.value + 0.6 * mic.value }],
  }));
  const ring2 = useAnimatedStyle(() => ({
    opacity: 0.18 + 0.3 * Math.max(pulse.value, mic.value),
    transform: [{ scale: 1.4 + 0.45 * pulse.value + 0.9 * mic.value }],
  }));

  const listening = phase === "listening";
  const round = { width: size, height: size, borderRadius: size / 2 };
  const colors = listening
    ? ([palette.turquoise, palette.turquoiseDeep] as const)
    : ([palette.lotlCoral, palette.rose] as const);
  return (
    <View
      style={[styles.orbBox, { width: size * 1.8, height: size * 1.8 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[styles.ring, round, { backgroundColor: listening ? palette.turquoiseLight : palette.lotlPink }, ring2]}
      />
      <Animated.View
        style={[styles.ring, round, { backgroundColor: listening ? palette.turquoise : palette.lotlCoral }, ring1]}
      />
      <Animated.View style={[styles.core, round, core]}>
        <LinearGradient colors={colors} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={styles.coreFill}>
          <Ionicons
            name={listening ? "mic" : phase === "thinking" ? "ellipsis-horizontal" : "chatbubble-ellipses"}
            size={Math.round(size * 0.27)}
            color="#FFFFFF"
          />
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

type Props = {
  conversation: Conversation;
  onChange: (conversation: Conversation) => void;
  onShowTranscript?: () => void;
  onTypeInstead?: () => void;
  /** FR-CHAT-11 subtitles: the translation and the reading (romaji / romaja / pinyin) line. */
  showTranslation?: boolean;
  showReading?: boolean;
  /** 13 Dec: start again on another topic (shown before the call starts). */
  onTopic?: (topic: string) => void;
  /** Guided mode (14 Dec): show easy replies under Lotl's question. */
  guided?: boolean;
};

/** The voice-call panel: orb, Lotl's current line, the hold-to-speak button and call controls. */
export function VoiceCall({
  conversation,
  onChange,
  onShowTranscript,
  onTypeInstead,
  showTranslation = true,
  showReading = false,
  onTopic,
  guided = false,
}: Props) {
  const { height, width } = useWindowDimensions();
  const compact = height < COMPACT_HEIGHT;
  const [phase, setPhase] = useState<CallPhase>("ready");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const phaseRef = useRef<CallPhase>("ready");
  const heard = useRef(false);
  const holdStart = useRef(0);
  const holdEnd = useRef(0);
  const releasePending = useRef(false);
  // Tap mode: listening goes on after a quick tap, and the next tap sends.
  const tapMode = useRef(false);
  const [tapping, setTapping] = useState(false);
  const sendingTap = useRef(false);
  const setTap = useCallback((on: boolean) => {
    tapMode.current = on;
    setTapping(on);
  }, []);
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;

  const go = useCallback((next: CallPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const recorder = useVoiceRecorder(async (take) => {
    const outcome = holdOutcome((holdEnd.current || Date.now()) - holdStart.current, heard.current);
    if (outcome !== "send") {
      setNotice(NOTICE[outcome]);
      go("turn");
      return;
    }
    go("thinking");
    const turnId = newTurnId();
    try {
      const result = await speakTurn(conversationRef.current.id, take.uri, turnId);
      onChange(result.conversation);
      const reply = result.messages[result.messages.length - 1];
      if (reply?.role === "assistant") lotlSays(reply.text);
      else go("turn");
    } catch (e) {
      if (isTimeout(e)) {
        try {
          const latest = await getConversation(conversationRef.current.id);
          if (hasTurn(latest, turnId)) {
            onChange(latest);
            const last = latest.transcript[latest.transcript.length - 1];
            if (last?.role === "assistant") return lotlSays(last.text);
          }
        } catch {
          // fall through to the error
        }
      }
      setError(errorMessage(e));
      go("turn");
    }
  });
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  function lotlSays(text: string) {
    go("lotl");
    void speakLearning(text, () => {
      if (phaseRef.current === "lotl") go("turn");
    }).then((spoken) => {
      // No voice for this language: the line is on screen, so it is the learner's turn.
      if (!spoken && phaseRef.current === "lotl") go("turn");
    });
  }

  const beginHold = useCallback(async () => {
    if (!canHold(phaseRef.current)) return;
    void stopSpeaking(); // holding cuts Lotl off
    setError(null);
    setNotice(null);
    heard.current = false;
    releasePending.current = false;
    setTap(false);
    holdStart.current = Date.now();
    holdEnd.current = 0;
    go("listening");
    if (recorderRef.current.isRecording || recorderRef.current.isBusy) return;
    try {
      await recorderRef.current.toggle();
    } catch (e) {
      setError(errorMessage(e));
      go("turn");
    }
  }, [go, setTap]);

  const endHold = useCallback(() => {
    if (phaseRef.current !== "listening") return;
    setTap(false);
    holdEnd.current = Date.now();
    if (recorderRef.current.isRecording) void recorderRef.current.toggle(); // stop -> onTake
    else releasePending.current = true; // still opening the microphone: stop once it is open
  }, [setTap]);

  /** The button pressed: in tap mode this is the tap that sends; otherwise a hold begins. */
  const pressIn = useCallback(() => {
    if (phaseRef.current === "listening" && tapMode.current) {
      sendingTap.current = true;
      endHold();
      return;
    }
    void beginHold();
  }, [beginHold, endHold]);

  /** The button let go: send after a real hold; after a quick tap keep listening (tap mode). */
  const pressOut = useCallback(() => {
    if (sendingTap.current) {
      sendingTap.current = false;
      return;
    }
    if (phaseRef.current !== "listening") return;
    if (releaseAction(Date.now() - holdStart.current, recorderRef.current.isRecording) === "tap-mode") setTap(true);
    else endHold();
  }, [endHold, setTap]);

  // Released before the microphone had opened: stop as soon as it is recording.
  useEffect(() => {
    if (recorder.isRecording && releasePending.current) {
      releasePending.current = false;
      void recorderRef.current.toggle();
    }
  }, [recorder.isRecording]);

  // Remember whether anything louder than silence was said while holding.
  useEffect(() => {
    if (recorder.isRecording && phase === "listening" && recorder.level >= HEARD_LEVEL) heard.current = true;
  }, [recorder.isRecording, recorder.level, phase]);

  // Laptop: hold Space to speak, release to send (not while typing in a field).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typing(e)) return;
      if (!canHold(phaseRef.current)) return;
      e.preventDefault();
      void beginHold();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e)) return;
      if (phaseRef.current === "listening") {
        e.preventDefault();
        endHold();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [beginHold, endHold]);

  // Laptop: letting go of the mouse anywhere (or leaving the window) ends a hold, so a release
  // outside the button never leaves the microphone stuck open. Touch releases and cancels are
  // left to the button (a phone's scroll, text menu or permission prompt must not end a turn),
  // and tap mode is ended only by the next tap.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const holdingWithMouse = () => phaseRef.current === "listening" && !tapMode.current;
    const up = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && holdingWithMouse() && Date.now() - holdStart.current >= TAP_MS) endHold();
    };
    const blur = () => {
      if (holdingWithMouse() && recorderRef.current.isRecording) endHold();
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("blur", blur);
    };
  }, [endHold]);

  // Phones: the button must not start a scroll, select text or open the long-press menu.
  const holdRef = useRef<unknown>(null);
  useEffect(() => {
    const el = holdRef.current as unknown as HTMLElement | null;
    if (Platform.OS !== "web" || !el?.addEventListener) return;
    const block = (e: Event) => e.preventDefault();
    el.addEventListener("contextmenu", block);
    el.addEventListener("selectstart", block);
    return () => {
      el.removeEventListener("contextmenu", block);
      el.removeEventListener("selectstart", block);
    };
  });

  // Leaving the screen stops Lotl's voice.
  useEffect(() => () => void stopSpeaking(), []);

  const lastLotl = [...conversation.transcript].reverse().find((m) => m.role === "assistant") as
    | PartnerMessage
    | undefined;
  const reading = showReading && lastLotl ? romanizedLine(lastLotl.tokens) : "";

  function start() {
    setError(null);
    setNotice(null);
    if (lastLotl) lotlSays(lastLotl.text);
    else go("turn");
  }

  function pause() {
    releasePending.current = false;
    setTap(false);
    go("paused");
    void stopSpeaking();
    if (recorderRef.current.isRecording) {
      heard.current = false; // stopping here never sends
      void recorderRef.current.toggle();
    }
  }

  const holding = phase === "listening";
  const holdable = canHold(phase) || holding;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.root, compact && styles.rootCompact]}
      keyboardShouldPersistTaps="handled"
    >
      <VoiceOrb phase={phase} level={recorder.level} size={orbSize(height)} />
      <Text style={styles.phase} accessibilityLiveRegion="polite">
        {phase === "listening" && tapping ? "Listening… tap to send" : LABEL[phase]}
      </Text>
      {lastLotl ? (
        <View style={styles.line}>
          <Text style={styles.lineText}>{lastLotl.text}</Text>
          {reading ? <Text style={styles.lineReading}>{reading}</Text> : null}
          {showTranslation && lastLotl.translation ? <Text style={styles.lineEn}>{lastLotl.translation}</Text> : null}
        </View>
      ) : null}
      {guided && phase !== "ready" ? <ReplySuggestions conversation={conversation} showReading={showReading} /> : null}
      {guided && phase === "ready" ? (
        <Text style={styles.hint}>Guided is on: after each question you will see easy answers to try (for complete beginners).</Text>
      ) : null}
      {onTopic && phase === "ready" ? (
        <View style={styles.topics} accessibilityRole="radiogroup" accessibilityLabel="Talk about">
          <Text style={styles.topicsLabel}>Talk about</Text>
          <View style={styles.topicRow}>
            {TALK_TOPICS.map((t) => {
              const first = conversation.transcript[0];
              const on = first?.role === "assistant" && t.key === first.topic;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => !on && onTopic(t.key)}
                  style={[styles.topic, on && styles.topicOn]}
                >
                  <Text style={[styles.topicText, on && styles.topicTextOn]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <ErrorMessage message={error ?? recorder.error} />
      {phase === "ready" || phase === "paused" ? (
        <Pressable accessibilityRole="button" onPress={start} style={[styles.button, styles.primary]}>
          <Ionicons name={phase === "ready" ? "call" : "play"} size={20} color="#FFFFFF" />
          <Text style={styles.primaryText}>{phase === "ready" ? "Start talking" : "Resume"}</Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          ref={holdRef as never}
          accessibilityLabel={holding ? (tapping ? "Tap to send" : "Release to send") : "Hold to speak"}
          accessibilityState={{ disabled: !holdable }}
          disabled={!holdable}
          onPressIn={pressIn}
          onPressOut={pressOut}
          style={[styles.hold, holding && styles.holdOn, !holdable && styles.holdOff, NO_TOUCH_GESTURES]}
        >
          <Ionicons name={tapping ? "send" : "mic"} size={26} color="#FFFFFF" />
          <Text style={styles.holdText}>{holding ? (tapping ? "Tap to send" : "Release to send") : "Hold to speak"}</Text>
        </Pressable>
      )}
      <View style={styles.controls}>
        {phase !== "ready" && phase !== "paused" ? (
          <Pressable accessibilityRole="button" onPress={pause} style={[styles.button, styles.secondary]}>
            <Ionicons name="pause" size={20} color={palette.roseDeep} />
            <Text style={styles.secondaryText}>Pause</Text>
          </Pressable>
        ) : null}
        {lastLotl && (phase === "turn" || phase === "paused") ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => lotlSays(lastLotl.text)}
            style={[styles.button, styles.secondary]}
          >
            <Ionicons name="volume-high" size={20} color={palette.roseDeep} />
            <Text style={styles.secondaryText}>Hear again</Text>
          </Pressable>
        ) : null}
        {onShowTranscript ? (
          <Pressable accessibilityRole="button" onPress={onShowTranscript} style={[styles.button, styles.secondary]}>
            <Ionicons name="chatbubbles-outline" size={20} color={palette.roseDeep} />
            <Text style={styles.secondaryText}>Transcript</Text>
          </Pressable>
        ) : null}
        {onTypeInstead ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              pause();
              onTypeInstead();
            }}
            style={[styles.button, styles.secondary]}
          >
            <Ionicons name="create-outline" size={20} color={palette.roseDeep} />
            <Text style={styles.secondaryText}>Type instead</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.hint}>
        {Platform.OS === "web" && width >= 768
          ? compact
            ? "Tip: you can also hold the Space bar."
            : "Press and hold the button (or the Space bar) while you speak, then let go to send."
          : "Hold the button while you speak and let go to send, or tap once to start and tap again to send."}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  root: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  rootCompact: { gap: 10, paddingVertical: 14 },
  orbBox: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute" },
  core: { overflow: "hidden", ...shadows.lift },
  coreFill: { flex: 1, alignItems: "center", justifyContent: "center" },
  phase: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink, textAlign: "center" },
  line: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 20,
    padding: 16,
    gap: 6,
    ...shadows.card,
  },
  lineText: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28, color: palette.ink, textAlign: "center" },
  lineReading: { fontFamily: fonts.semibold, fontSize: 15, color: palette.turquoiseDeep, textAlign: "center" },
  lineEn: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted, textAlign: "center" },
  notice: { fontFamily: fonts.semibold, fontSize: 14, color: palette.roseDeep, textAlign: "center" },
  hold: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minWidth: 240,
    height: 64,
    paddingHorizontal: 28,
    borderRadius: 999,
    backgroundColor: palette.turquoiseDeep,
    cursor: "pointer",
    userSelect: "none",
    ...shadows.lift,
  },
  holdOn: { backgroundColor: palette.turquoise, transform: [{ scale: 1.05 }] },
  holdOff: { opacity: 0.45 },
  holdText: { fontFamily: fonts.bold, fontSize: 18, color: "#FFFFFF" },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 18,
    height: 48,
    borderRadius: 999,
    cursor: "pointer",
  },
  primary: { backgroundColor: palette.rose },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: "#FFFFFF" },
  secondary: { backgroundColor: palette.roseSoft },
  secondaryText: { fontFamily: fonts.bold, fontSize: 15, color: palette.roseDeep },
  topics: { width: "100%", maxWidth: 520, gap: 6, alignItems: "center" },
  topicsLabel: { fontFamily: fonts.bold, fontSize: 12, color: palette.muted, textTransform: "uppercase", letterSpacing: 0.6 },
  topicRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  topic: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: palette.roseSoft },
  topicOn: { backgroundColor: palette.roseDeep, borderColor: palette.roseDeep },
  topicText: { fontFamily: fonts.semibold, fontSize: 13, color: palette.roseDeep },
  topicTextOn: { color: "#FFFFFF" },
  hint: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center", maxWidth: 420 },
});
