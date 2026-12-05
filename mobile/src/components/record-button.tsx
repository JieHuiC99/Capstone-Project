import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { Lotl } from "@/components/lotl";
import { PressableScale } from "@/components/motion";
import { HEARD_LEVEL } from "@/lib/mic-level";
import { fonts, gradients, palette } from "@/theme";

type Props = {
  recording: boolean;
  busy: boolean;
  seconds: number;
  onPress: () => void;
  compact?: boolean;
  /** Microphone loudness 0..1 while recording; the ring and bars follow it. */
  level?: number;
};

/** After this long recording with nothing heard, the button says it cannot hear the learner. */
const SILENT_HINT_MS = 2500;

/** Whether the voice has been heard recently, for the label under the button. */
function useHeard(recording: boolean, level: number) {
  const lastHeard = useRef(0);
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!recording) {
      setSilent(false);
      return;
    }
    lastHeard.current = Date.now();
    const timer = setInterval(() => setSilent(Date.now() - lastHeard.current > SILENT_HINT_MS), 300);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    if (recording && level >= HEARD_LEVEL) lastHeard.current = Date.now();
  }, [recording, level]);
  return { hearing: recording && level >= HEARD_LEVEL, silent };
}

/** A ring behind the button that grows with the voice (no movement when nothing is heard). */
function LevelRing({ level, size, color }: { level: number; size: number; color: string }) {
  const reduced = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withTiming(level, { duration: 90 });
  }, [level, v]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.18 + 0.4 * v.value,
    transform: [{ scale: reduced ? 1.1 : 1 + 0.55 * v.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]}
    />
  );
}

const BAR_WEIGHTS = [0.55, 0.85, 1, 0.8, 0.6];

/** Five bars whose height is the live microphone level. */
function LevelBars({ level }: { level: number }) {
  return (
    <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {BAR_WEIGHTS.map((w, i) => (
        <View key={i} style={[styles.bar, { height: 6 + 26 * Math.min(1, level * w * 1.2) }]} />
      ))}
    </View>
  );
}

/** Tap to start recording, tap again to stop and send. Pulses and "listens" while recording. */
export function RecordButton({ recording, busy, seconds, onPress, compact, level = 0 }: Props) {
  const { hearing, silent } = useHeard(recording, level);
  const label = !recording
    ? "Tap to speak"
    : silent
      ? `Can't hear you: speak up or check the mic · ${seconds}s`
      : hearing
        ? `Hearing you… tap to stop · ${seconds}s`
        : `Listening… tap to stop · ${seconds}s`;
  const a11y = recording ? "Stop recording and send" : "Start recording";

  if (compact) {
    return (
      <View style={styles.compactWrap}>
        {recording ? <LevelRing level={level} size={46} color={palette.danger} /> : null}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={a11y}
          accessibilityState={{ busy, disabled: busy }}
          onPress={onPress}
          disabled={busy}
          style={[styles.compact, recording ? styles.recording : styles.idleCompact, busy && styles.dimmed]}
        >
          {busy ? (
            <ActivityIndicator color={palette.rose} />
          ) : (
            <Ionicons name={recording ? "stop" : "mic"} size={22} color={recording ? "#FFFFFF" : palette.roseDeep} />
          )}
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={styles.largeWrap}>
      {/* Lotl mirrors the recorder: listening while you speak, thinking while it is transcribed. */}
      {recording ? (
        <Lotl emotion="listening" size="sm" decorative />
      ) : busy ? (
        <Lotl emotion="thinking" size="sm" decorative />
      ) : null}
      <View style={styles.center}>
        {recording ? <LevelRing level={level} size={96} color={palette.danger} /> : null}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={a11y}
          accessibilityState={{ busy, disabled: busy }}
          onPress={onPress}
          disabled={busy}
          style={[styles.circleShell, busy && styles.dimmed]}
        >
          {recording ? (
            <View style={[styles.circle, styles.recording]}>
              <Ionicons name="stop" size={34} color="#FFFFFF" />
            </View>
          ) : (
            <LinearGradient colors={gradients.primary} style={styles.circle}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="mic" size={36} color="#FFFFFF" />}
            </LinearGradient>
          )}
        </PressableScale>
      </View>
      {recording ? <LevelBars level={level} /> : null}
      <Text style={[styles.label, silent && styles.labelWarn]} accessibilityLiveRegion="polite">{busy ? "Listening to your recording…" : label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  largeWrap: { alignItems: "center", gap: 12, paddingVertical: 8 },
  center: { width: 96, height: 96, alignItems: "center", justifyContent: "center" },
  circleShell: { borderRadius: 44 },
  circle: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  recording: { backgroundColor: palette.danger },
  label: { fontFamily: fonts.bold, fontSize: 15, color: palette.ink, textAlign: "center" },
  labelWarn: { color: palette.warn },
  bars: { flexDirection: "row", alignItems: "center", gap: 5, height: 34 },
  bar: { width: 6, borderRadius: 3, backgroundColor: palette.rose },
  compactWrap: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  compact: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  idleCompact: { backgroundColor: palette.roseSoft },
  dimmed: { opacity: 0.55 },
});
