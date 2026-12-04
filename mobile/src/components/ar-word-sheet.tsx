/**
 * The word sheet (FR-AR-01, FR-AR-04): opened by tapping a tag or by "What's this?". It shows the
 * word, reading, meaning, the English name of the object, the language and whether the word is on
 * the exam list or an "Around me" extra. Saving to the review deck is the learner's choice.
 * For What's this? results, "or maybe" chips switch to the other likely matches.
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ErrorMessage } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { addArCard, wordSheetModel, type ArItem, type ArStatus } from "@/lib/ar";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius } from "@/theme";

export type SheetChoice = { item: ArItem; status: ArStatus; english: string; score?: number };

type Props = {
  choices: SheetChoice[]; // first = shown; others are "or maybe" alternatives
  onClose: () => void;
  onSaved: (itemId: number, status: ArStatus) => void;
};

export function ArWordSheet({ choices, onClose, onSaved }: Props) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Record<number, ArStatus>>({});
  const [error, setError] = useState<string | null>(null);
  const choice = choices[index];

  useEffect(() => {
    setIndex(0);
    setSaved({});
    setError(null);
  }, [choices]);

  useEffect(() => {
    // Tell screen-reader users which word the sheet shows when it opens or the choice changes.
    if (choice) AccessibilityInfo.announceForAccessibility(`${choice.item.expression}, ${choice.english}`);
  }, [choice]);

  if (!choice) return null;
  const status = saved[choice.item.id] ?? choice.status;
  const model = wordSheetModel(choice.item, status, saving);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const result = await addArCard(choice.item.id);
      setSaved((s) => ({ ...s, [choice.item.id]: result.status }));
      onSaved(choice.item.id, result.status);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal transparent visible animationType={reduced ? "none" : "slide"} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close word details" />
      <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]} accessibilityViewIsModal>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.content} bounces={false}>
          <View style={styles.header}>
            <Text style={styles.badge}>{model.badge}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={12}
            >
              <Ionicons name="close" size={24} color={palette.muted} />
            </Pressable>
          </View>

          <Text style={styles.word} accessibilityRole="header">
            {model.title}
          </Text>
          {model.reading ? <Text style={styles.reading}>{model.reading}</Text> : null}

          <View style={styles.rows}>
            <Row label="In English" value={model.english} />
            <Row label={model.meaningLabel} value={model.meaning} />
            <Row label="Language" value={model.language} />
            {choice.score !== undefined ? (
              <Row label="Lotl's confidence" value={`${Math.round(choice.score * 100)}%`} />
            ) : null}
          </View>

          {choices.length > 1 ? (
            <View style={styles.maybe}>
              <Text style={styles.maybeLabel}>Not right? Or maybe…</Text>
              <View style={styles.chips}>
                {choices.map((c, i) =>
                  i === index ? null : (
                    <Pressable
                      key={c.item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Show ${c.item.expression}, ${c.english}`}
                      onPress={() => setIndex(i)}
                      style={styles.chip}
                    >
                      <Text style={styles.chipText}>
                        {c.item.expression} · {c.english}
                      </Text>
                    </Pressable>
                  ),
                )}
              </View>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              title="Hear it"
              icon="volume-high-outline"
              variant="secondary"
              onPress={() => void speakLearning(choice.item.expression)}
            />
            <Button
              title={model.saveLabel}
              icon={model.canSave ? "add-circle-outline" : "checkmark-circle-outline"}
              onPress={() => void save()}
              loading={saving}
              disabled={!model.canSave}
            />
          </View>
          <ErrorMessage message={error} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(42, 21, 32, 0.35)" },
  sheet: {
    backgroundColor: palette.paper,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    padding: 20,
    maxHeight: "88%",
  },
  content: { gap: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badge: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: palette.roseDeep,
    backgroundColor: palette.roseSoft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  word: { fontFamily: fonts.black, fontSize: 40, color: palette.ink, flexShrink: 1 },
  reading: { fontFamily: fonts.medium, fontSize: 18, color: palette.muted, marginTop: -6 },
  rows: { gap: 6, marginTop: 4 },
  row: { flexDirection: "row", gap: 10 },
  rowLabel: { fontFamily: fonts.semibold, fontSize: 15, color: palette.muted, width: "38%", maxWidth: 128 },
  rowValue: { fontFamily: fonts.regular, fontSize: 15, color: palette.ink, flex: 1 },
  maybe: { gap: 6, marginTop: 4 },
  maybeLabel: { fontFamily: fonts.semibold, fontSize: 14, color: palette.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1.5,
    borderColor: palette.lotlPink,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.roseDeep },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 6 },
});
