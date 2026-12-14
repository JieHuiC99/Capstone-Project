import Ionicons from "@expo/vector-icons/Ionicons";
import { useThree } from "@react-three/fiber";
import { Component, forwardRef, useEffect, useImperativeHandle, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { PerspectiveCamera } from "three";

import { colors } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { addWord } from "@/lib/chat";
import { fonts } from "@/theme";

import type { WorldObject } from "./cafe-state";

/**
 * The pieces both 3D worlds (the café and the street) put around their canvas: the error
 * boundary that falls back to 2D, the field of view, the hover tip and the word card.
 */

/** Catches a canvas, GL or model-loading failure so the screen can fall back to 2D. */
export class SceneBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Keeps about a 90° view across, whatever the screen's shape: a wide landscape phone needs a
 * smaller vertical angle, a tall portrait window a bigger one (clamped so it never fish-eyes).
 */
export function FieldOfView() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const vertical = (2 * Math.atan(Math.tan(Math.PI / 4) / aspect) * 180) / Math.PI;
    const cam = camera as PerspectiveCamera;
    cam.fov = Math.max(50, Math.min(80, vertical));
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

export type TipHandle = { move: (point: { x: number; y: number } | null) => void };

/** The little label that follows the mouse over something clickable (web). */
export const HoverTip = forwardRef<TipHandle, { text: string | null; testID?: string }>(function HoverTip(
  { text, testID = "cafe-hover-tip" },
  ref,
) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  useImperativeHandle(ref, () => ({ move: setPoint }), []);
  if (!text || !point) return null;
  return (
    <View style={[styles.tip, { left: point.x + 16, top: point.y + 12 }]} pointerEvents="none" testID={testID}>
      <Ionicons name="sparkles" size={13} color={colors.primary} />
      <Text style={styles.tipText}>{text}</Text>
    </View>
  );
});

import { romajiOf } from "@/lib/kana-romaji";
import { readingToggle } from "@/lib/subtitles";
import { useOptionalProfile } from "@/providers/profile-provider";

type Save = { state: "idle" } | { state: "saving" } | { state: "saved"; created: boolean } | { state: "error"; message: string };

/**
 * A tapped object's word. "Save to cards" adds it to the learner's flashcards through the same
 * endpoint as a word tapped in chat (POST /api/cards/from-word/, FR-WORLD-03); saving twice
 * finds the existing card instead of making a second one. Tapping the word closes the card.
 */
export function WordCard({
  word,
  onClose,
  testID,
}: {
  word: WorldObject;
  onClose: () => void;
  testID: string;
}) {
  const [save, setSave] = useState<Save>({ state: "idle" });
  // 16 Dec: romaji under a Japanese word when the learner's reading switch is on (with a switch
  // right on the card). Korean and Chinese words already carry romanization and pinyin.
  const profileState = useOptionalProfile();
  const profile = profileState?.profile ?? null;
  const reading = profile && profile.target_language === "ja" ? readingToggle(profile) : null;
  const romaji = reading?.on ? romajiOf(word.expression, word.reading) : "";

  async function saveWord() {
    setSave({ state: "saving" });
    try {
      const added = await addWord(word.expression, word.reading, word.meaning);
      setSave({ state: "saved", created: added.created });
    } catch (e) {
      setSave({ state: "error", message: errorMessage(e) });
    }
  }

  return (
    <View style={styles.word} accessibilityLiveRegion="polite" testID={testID}>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={`${word.expression}, ${word.meaning}. Tap to close.`}
        style={styles.wordText}
      >
        <Text style={styles.expression}>{word.expression}</Text>
        {word.reading && word.reading !== word.expression ? <Text style={styles.reading}>{word.reading}</Text> : null}
        {romaji ? <Text style={styles.reading}>{romaji}</Text> : null}
        <Text style={styles.meaning}>{word.meaning}</Text>
      </Pressable>
      {reading ? (
        <Pressable
          onPress={() => void profileState?.update(reading.changes(!reading.on)).catch(() => undefined)}
          accessibilityRole="switch"
          accessibilityLabel={`${reading.label} under the word`}
          accessibilityState={{ checked: reading.on }}
          style={[styles.romajiChip, reading.on && styles.romajiChipOn]}
          testID="word-romaji"
        >
          <Text style={[styles.romajiText, reading.on && { color: "#FFFFFF" }]}>{reading.label}</Text>
        </Pressable>
      ) : null}
      {save.state === "saved" ? (
        <View style={styles.saved} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
          <Text style={styles.savedText}>{save.created ? "Saved to your cards" : "Already in your cards"}</Text>
        </View>
      ) : (
        <Pressable
          onPress={() => void saveWord()}
          disabled={save.state === "saving"}
          accessibilityRole="button"
          accessibilityLabel={`Save ${word.expression} to my cards`}
          style={({ pressed }) => [styles.save, pressed && { opacity: 0.85 }]}
          testID="world-save-word"
        >
          {save.state === "saving" ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
          )}
          <Text style={styles.saveText}>Save to cards</Text>
        </Pressable>
      )}
      {save.state === "error" ? <Text style={styles.error}>{save.message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  romajiChip: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: colors.primary },
  romajiChipOn: { backgroundColor: colors.primary },
  romajiText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  tip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.text },
  word: {
    minWidth: 190,
    maxWidth: 320,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
    gap: 8,
  },
  wordText: { alignItems: "center" },
  expression: { fontSize: 32, fontFamily: fonts.black, color: colors.text, textAlign: "center" },
  reading: { fontSize: 15, color: colors.text },
  meaning: { fontSize: 14, color: colors.muted, textAlign: "center" },
  save: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  saveText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 13 },
  saved: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8 },
  savedText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  error: { fontSize: 12, color: colors.danger, textAlign: "center" },
});
