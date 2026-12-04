import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui";
import { fonts, palette, radius } from "@/theme";

export type SheetAction = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "accent";
  icon?: string;
};

type Props = {
  visible: boolean;
  title: string;
  /** A short line or any content under the title. */
  body?: ReactNode;
  actions?: SheetAction[];
  onClose: () => void;
};

/**
 * A bottom sheet with a title, a short explanation and up to three actions. Used instead of
 * `Alert.alert`, which does nothing in a web browser, so the same confirmations work on the
 * phone and on the hosted web demo (H4 consistency, H9 error recovery).
 */
export function ActionSheet({ visible, title, body, actions = [], onClose }: Props) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal transparent visible animationType={reduced ? "none" : "slide"} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: 24 + insets.bottom }]} accessibilityViewIsModal>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={22} color={palette.muted} />
          </Pressable>
        </View>
        {/* Long explanations scroll inside the sheet, so it never runs off a short screen. */}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} bounces={false}>
          {typeof body === "string" ? <Text style={styles.body}>{body}</Text> : body}
          {actions.length ? (
            <View style={styles.actions}>
              {actions.map((a) => (
                <Button
                  key={a.label}
                  title={a.label}
                  variant={a.variant ?? "secondary"}
                  icon={a.icon as never}
                  onPress={a.onPress}
                />
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(42, 21, 32, 0.35)" },
  sheet: {
    backgroundColor: palette.paper,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    padding: 20,
    gap: 12,
    width: "100%",
    maxWidth: 560,
    maxHeight: "85%",
    alignSelf: "center",
  },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: palette.ink },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: palette.ink },
  actions: { gap: 10, marginTop: 4 },
});
