import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
import { getConversation, hasTurn, newTurnId, type Conversation, type PartnerMessage } from "@/lib/chat";
import { HEARD_LEVEL } from "@/lib/mic-level";
import { speakLearning, stopSpeaking } from "@/lib/speech";
import { speakTurn } from "@/lib/voice";
import { fonts, palette, shadows } from "@/theme";

/**
 * FR-VOICE-07 (8 Dec, supervisor feedback): Speaking practice as a hands-free voice call, like a
 * phone call with a tutor. Lotl speaks, the microphone opens by itself, a pause of SILENCE_MS
 * after the learner has spoken sends the turn, Lotl answers aloud, and the loop goes on until
 * the learner pauses or ends it. The orb shows who is talking.
 */
export type CallPhase = "ready" | "lotl" | "listening" | "thinking" | "paused";

/** Silence after speech that ends a turn. */
export const SILENCE_MS = 1500;
/** With nothing heard for this long the call pauses instead of sending silence. */
export const NO_SPEECH_MS = 9000;

/**
 * Pure helper (tested): whether the learner's turn is over, given when speech was last heard
 * (`lastHeard`, null if never) and when listening began.
 */
export function turnDecision(now: number, startedAt: number, lastHeard: number | null): "wait" | "send" | "pause" {
  if (lastHeard !== null) return now - lastHeard >= SILENCE_MS ? "send" : "wait";
  return now - startedAt >= NO_SPEECH_MS ? "pause" : "wait";
}

const LABEL: Record<CallPhase, string> = {
  ready: "Tap Start and Lotl will ask you a question",
  lotl: "Lotl is speaking…",
  listening: "Your turn: speak now",
  thinking: "Lotl is thinking…",
  paused: "Paused",
};

/** A glowing orb: it ripples while Lotl talks, follows your voice while you talk, breathes otherwise. */
export function VoiceOrb({ phase, level }: { phase: CallPhase; level: number }) {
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
  const colors = listening
    ? ([palette.turquoise, palette.turquoiseDeep] as const)
    : ([palette.lotlCoral, palette.rose] as const);
  return (
    <View style={styles.orbBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.ring, { backgroundColor: listening ? palette.turquoiseLight : palette.lotlPink }, ring2]} />
      <Animated.View style={[styles.ring, { backgroundColor: listening ? palette.turquoise : palette.lotlCoral }, ring1]} />
      <Animated.View style={[styles.core, core]}>
        <LinearGradient colors={colors} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={styles.coreFill}>
          <Ionicons
            name={listening ? "mic" : phase === "thinking" ? "ellipsis-horizontal" : "chatbubble-ellipses"}
            size={40}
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
};

/** The voice-call panel: orb, Lotl's current line, and the call controls. */
export function VoiceCall({ conversation, onChange, onShowTranscript, onTypeInstead }: Props) {
  const [phase, setPhase] = useState<CallPhase>("ready");
  const [error, setError] = useState<string | null>(null);
  const phaseRef = useRef<CallPhase>("ready");
  const heard = useRef<number | null>(null);
  const listenStart = useRef(0);
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;

  const go = useCallback((next: CallPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const recorder = useVoiceRecorder(async (take) => {
    if (heard.current === null) {
      // Nothing was said: pause rather than send silence.
      go("paused");
      return;
    }
    go("thinking");
    const turnId = newTurnId();
    try {
      const result = await speakTurn(conversationRef.current.id, take.uri, turnId);
      onChange(result.conversation);
      const reply = result.messages[result.messages.length - 1];
      if (reply?.role === "assistant") lotlSays(reply.text);
      else go("paused");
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
      go("paused");
    }
  });
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const listen = useCallback(async () => {
    if (phaseRef.current === "paused") return;
    heard.current = null;
    listenStart.current = Date.now();
    go("listening");
    try {
      await recorderRef.current.toggle();
    } catch (e) {
      setError(errorMessage(e));
      go("paused");
    }
  }, [go]);

  function lotlSays(text: string) {
    go("lotl");
    void speakLearning(text, () => {
      if (phaseRef.current === "lotl") void listen();
    }).then((spoken) => {
      // No voice for this language: show the text and go straight to the learner's turn.
      if (!spoken && phaseRef.current === "lotl") void listen();
    });
  }

  // Watch the microphone: a pause after speech ends the turn (the recorder then sends it).
  useEffect(() => {
    if (!recorder.isRecording || phase !== "listening") return;
    if (recorder.level >= HEARD_LEVEL) heard.current = Date.now();
  }, [recorder.isRecording, recorder.level, phase]);
  useEffect(() => {
    if (phase !== "listening") return;
    const timer = setInterval(() => {
      if (!recorderRef.current.isRecording) return;
      const decision = turnDecision(Date.now(), listenStart.current, heard.current);
      if (decision !== "wait") void recorderRef.current.toggle();
    }, 200);
    return () => clearInterval(timer);
  }, [phase]);

  // Leaving the screen stops Lotl's voice.
  useEffect(() => () => void stopSpeaking(), []);

  const lastLotl = [...conversation.transcript].reverse().find((m) => m.role === "assistant") as
    | PartnerMessage
    | undefined;

  function start() {
    setError(null);
    if (lastLotl) lotlSays(lastLotl.text);
    else void listen();
  }

  function pause() {
    go("paused");
    void stopSpeaking();
    if (recorderRef.current.isRecording) void recorderRef.current.toggle(); // nothing heard -> not sent
  }

  return (
    <View style={styles.root}>
      <VoiceOrb phase={phase} level={recorder.level} />
      <Text style={styles.phase} accessibilityLiveRegion="polite">
        {LABEL[phase]}
      </Text>
      {lastLotl ? (
        <View style={styles.line}>
          <Text style={styles.lineText}>{lastLotl.text}</Text>
          {lastLotl.translation ? <Text style={styles.lineEn}>{lastLotl.translation}</Text> : null}
        </View>
      ) : null}
      <ErrorMessage message={error ?? recorder.error} />
      <View style={styles.controls}>
        {phase === "ready" || phase === "paused" ? (
          <Pressable accessibilityRole="button" onPress={start} style={[styles.button, styles.primary]}>
            <Ionicons name={phase === "ready" ? "call" : "play"} size={20} color="#FFFFFF" />
            <Text style={styles.primaryText}>{phase === "ready" ? "Start talking" : "Resume"}</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={pause} style={[styles.button, styles.secondary]}>
            <Ionicons name="pause" size={20} color={palette.roseDeep} />
            <Text style={styles.secondaryText}>Pause</Text>
          </Pressable>
        )}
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
        Speak after the orb turns green. Stop talking for a moment and Lotl answers.
      </Text>
    </View>
  );
}

const ORB = 150;

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 24 },
  orbBox: { width: ORB * 2, height: ORB * 2, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: ORB, height: ORB, borderRadius: ORB / 2 },
  core: { width: ORB, height: ORB, borderRadius: ORB / 2, overflow: "hidden", ...shadows.lift },
  coreFill: { flex: 1, alignItems: "center", justifyContent: "center" },
  phase: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink, textAlign: "center" },
  line: {
    maxWidth: 520,
    alignSelf: "stretch",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 20,
    padding: 16,
    gap: 6,
    ...shadows.card,
  },
  lineText: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28, color: palette.ink, textAlign: "center" },
  lineEn: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted, textAlign: "center" },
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
  hint: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center", maxWidth: 420 },
});
