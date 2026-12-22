import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, CenteredLoading, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { listSavedChats, requestOpenChat, savedWhen, type SavedChat } from "@/lib/saved-chats";
import { fonts, palette } from "@/theme";

/** FR-CHAT-12: the learner's earlier chats and spoken practices, to read again or carry on. */
export default function SavedChatsScreen() {
  const [chats, setChats] = useState<SavedChat[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      listSavedChats()
        .then(setChats)
        .catch((e) => setError(errorMessage(e)));
    }, []),
  );

  function open(chat: SavedChat) {
    requestOpenChat(chat.id);
    // The Talk screen is underneath, unless this page was opened by its address or reloaded.
    if (router.canGoBack()) router.back();
    else router.replace("/chat");
  }

  if (!chats && !error) return <CenteredLoading label="Opening your chats…" />;

  return (
    <Screen>
      <Title>Your chats</Title>
      <Body>Tap a chat to read it again or carry on where you stopped.</Body>
      <ErrorMessage message={error} />
      {chats?.length === 0 ? (
        <View style={styles.empty} testID="no-saved-chats">
          <Ionicons name="chatbubbles-outline" size={32} color={palette.muted} />
          <Text style={styles.emptyText}>No chats yet. Talk with Lotl and they will be saved here.</Text>
        </View>
      ) : null}
      {chats?.map((chat) => (
        <Pressable
          key={chat.id}
          accessibilityRole="button"
          accessibilityLabel={`Open chat: ${chat.title}`}
          onPress={() => open(chat)}
          style={({ pressed }) => [styles.card, pressed && styles.dimmed]}
          testID={`saved-chat-${chat.id}`}
        >
          <Ionicons name={chat.mode === "voice" ? "mic-outline" : "chatbubble-outline"} size={20} color={palette.rose} />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={2}>
              {chat.title}
            </Text>
            <Text style={styles.meta}>
              {[
                chat.mode === "voice" ? "Speaking" : "Chat",
                chat.message_count > 0 ? `${chat.message_count} ${chat.message_count === 1 ? "message" : "messages"}` : "",
                savedWhen(chat.updated_at),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.muted} />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  meta: { fontSize: 12, fontFamily: fonts.medium, color: colors.muted },
  empty: { alignItems: "center", gap: 8, paddingVertical: 32 },
  emptyText: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted, textAlign: "center" },
  dimmed: { opacity: 0.6 },
});
