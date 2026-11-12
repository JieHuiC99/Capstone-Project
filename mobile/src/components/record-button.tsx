import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { PressableScale, PulseRing, WaveBars } from "@/components/motion";
import { fonts, gradients, palette } from "@/theme";

type Props = {
  recording: boolean;
  busy: boolean;
  seconds: number;
  onPress: () => void;
  compact?: boolean;
};

/** Tap to start recording, tap again to stop and send. Pulses and "listens" while recording. */
export function RecordButton({ recording, busy, seconds, onPress, compact }: Props) {
  const label = recording ? `Stop · ${seconds}s` : "Tap to speak";
  const a11y = recording ? "Stop recording and send" : "Start recording";

  if (compact) {
    return (
      <View style={styles.compactWrap}>
        <PulseRing active={recording} size={46} />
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
        <PulseRing active={recording} size={96} />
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
      {recording ? <WaveBars active /> : null}
      <Text style={styles.label}>{busy ? "Listening to your recording…" : label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  largeWrap: { alignItems: "center", gap: 12, paddingVertical: 8 },
  center: { width: 96, height: 96, alignItems: "center", justifyContent: "center" },
  circleShell: { borderRadius: 44 },
  circle: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  recording: { backgroundColor: palette.danger },
  label: { fontFamily: fonts.bold, fontSize: 15, color: palette.ink },
  compactWrap: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  compact: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  idleCompact: { backgroundColor: palette.roseSoft },
  dimmed: { opacity: 0.55 },
});
