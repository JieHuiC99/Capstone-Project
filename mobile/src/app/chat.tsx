import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, colors, ErrorMessage, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { startChat, type Conversation } from "@/lib/chat";
import { chatPlaceholder } from "@/lib/partner-text";
import { useProfile } from "@/providers/profile-provider";

/** Free conversation practice with grammar feedback (FR-CHAT-01..04). */
export default function ChatScreen() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useProfile();
  const [attempt, setAttempt] = useState(0);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    let active = true;
    setError(null);
    startChat({ fresh })
      .then((created) => active && setConversation(created))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [attempt, fresh]);

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} />
        <Button title="Try again" onPress={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  }
  if (!conversation) return <CenteredLoading />;

  const startNew = () => {
    setConversation(null);
    setFresh(true);
    setAttempt((n) => n + 1);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              {/* FR-CHAT-10: what this conversation showed, and what to do next. Icons fit a phone header. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See a summary of this conversation"
                onPress={() => router.push(`/summary/${conversation.id}` as Href)}
                hitSlop={8}
                style={headerButton}
              >
                <Ionicons name="stats-chart-outline" size={22} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Start a new conversation"
                onPress={startNew}
                hitSlop={8}
                style={headerButton}
              >
                <Ionicons name="create-outline" size={23} color={colors.primary} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ConversationView
        conversation={conversation}
        onChange={setConversation}
        placeholder={chatPlaceholder(profile?.target_language)}
      />
    </>
  );
}

const headerButton = { width: 40, height: 40, alignItems: "center", justifyContent: "center" } as const;
