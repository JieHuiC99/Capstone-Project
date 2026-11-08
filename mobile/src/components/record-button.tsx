import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { colors } from "@/components/ui";

type Props = {
  recording: boolean;
  busy: boolean;
  seconds: number;
  onPress: () => void;
  compact?: boolean;
};

/** Tap to start recording, tap again to stop and send. */
export function RecordButton({ recording, busy, seconds, onPress, compact }: Props) {
  const label = busy ? "" : recording ? `Stop · ${seconds}s` : compact ? "🎤" : "Tap to speak";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={recording ? "Stop recording and send" : "Start recording"}
      accessibilityState={{ busy, disabled: busy }}
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [
        compact ? styles.compact : styles.large,
        recording ? styles.recording : styles.idle,
        (pressed || busy) && styles.dimmed,
      ]}
    >
      {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.text}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  large: { borderRadius: 40, paddingVertical: 18, alignItems: "center" },
  compact: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, minWidth: 52, alignItems: "center" },
  idle: { backgroundColor: colors.primary },
  recording: { backgroundColor: colors.danger },
  dimmed: { opacity: 0.6 },
  text: { color: colors.primaryText, fontSize: 16, fontWeight: "600" },
});
