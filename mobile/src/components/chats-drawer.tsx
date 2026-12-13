import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, SlideInLeft, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { errorMessage } from "@/lib/api";
import { listSavedChats, savedWhen, type SavedChat } from "@/lib/saved-chats";
import { fonts, palette } from "@/theme";

type Props = {
  visible: boolean;
  /** The chat that is open now, highlighted in the list. */
  currentId?: number;
  onClose: () => void;
  onOpen: (id: number) => void;
  onNew: () => void;
};

/**
 * FR-CHAT-12: the learner's earlier chats in a panel that slides in from the left, like the chat
 * apps they already know. Picking one opens it in place; "New chat" starts a fresh one.
 */
export function ChatsDrawer({ visible, currentId, onClose, onOpen, onNew }: Props) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [chats, setChats] = useState<SavedChat[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fetch each time it opens, so the chat you just had is in the list.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setError(null);
    listSavedChats()
      .then((rows) => active && setChats(rows))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Animated.View entering={reduced ? undefined : FadeIn.duration(150)} style={styles.scrim}>
          <Pressable style={styles.fill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close your chats" />
        </Animated.View>
        <Animated.View
          entering={reduced ? undefined : SlideInLeft.duration(220)}
          style={[styles.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}
          testID="chats-drawer"
        >
          <View style={styles.head}>
            <Text style={styles.heading}>Your chats</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={palette.ink} />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start a new chat"
            onPress={onNew}
            style={({ pressed }) => [styles.new, pressed && styles.dimmed]}
            testID="drawer-new-chat"
          >
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.newText}>New chat</Text>
          </Pressable>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {!chats && !error ? <Text style={styles.empty}>Loading…</Text> : null}
            {chats?.length === 0 ? (
              <Text style={styles.empty} testID="no-saved-chats">
                No chats yet. Talk with Lotl and they will be saved here.
              </Text>
            ) : null}
            {chats?.map((chat) => (
              <Pressable
                key={chat.id}
                accessibilityRole="button"
                accessibilityLabel={`Open chat: ${chat.title}`}
                onPress={() => onOpen(chat.id)}
                style={({ pressed }) => [styles.row, chat.id === currentId && styles.rowActive, pressed && styles.dimmed]}
                testID={`saved-chat-${chat.id}`}
              >
                <Ionicons
                  name={chat.mode === "voice" ? "mic-outline" : "chatbubble-outline"}
                  size={18}
                  color={palette.roseDeep}
                />
                <View style={styles.text}>
                  <Text style={styles.title} numberOfLines={1}>
                    {chat.title}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[chat.mode === "voice" ? "Speaking" : "Chat", savedWhen(chat.updated_at)].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: "row" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(40,16,26,0.45)" },
  fill: { flex: 1 },
  panel: {
    width: "82%",
    maxWidth: 340,
    backgroundColor: palette.paper,
    paddingHorizontal: 16,
    gap: 12,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 12,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { fontFamily: fonts.bold, fontSize: 20, color: palette.ink },
  new: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: palette.roseDeep,
  },
  newText: { fontFamily: fonts.bold, fontSize: 15, color: "#fff" },
  list: { gap: 4, paddingBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12 },
  rowActive: { backgroundColor: palette.line },
  text: { flex: 1, gap: 1 },
  title: { fontFamily: fonts.semibold, fontSize: 15, color: palette.ink },
  meta: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted },
  empty: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted, paddingVertical: 24, textAlign: "center" },
  error: { fontFamily: fonts.medium, fontSize: 14, color: palette.roseDeep, paddingVertical: 12 },
  dimmed: { opacity: 0.6 },
});
