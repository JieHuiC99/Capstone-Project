import { useEffect, useState } from "react";

import { ConversationView } from "@/components/conversation-view";
import { Button, CenteredLoading, ErrorMessage, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { startChat, type Conversation } from "@/lib/chat";

/** Free conversation practice with grammar feedback (FR-CHAT-01..04). */
export default function ChatScreen() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    startChat()
      .then((created) => active && setConversation(created))
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [attempt]);

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} />
        <Button title="Try again" onPress={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  }
  if (!conversation) return <CenteredLoading />;

  return (
    <ConversationView
      conversation={conversation}
      onChange={setConversation}
      placeholder="日本語で話しましょう (e.g. 週末に映画を見ました。)"
    />
  );
}
