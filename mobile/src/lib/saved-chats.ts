import { apiFetch } from "./api";

/** One row of the saved-chats list (FR-CHAT-12). */
export type SavedChat = {
  id: number;
  mode: "chat" | "roleplay" | "voice";
  title: string;
  message_count: number;
  updated_at: string;
};

/**
 * The learner's earlier chats and spoken practices in this course, newest first.
 *
 * A server from before the list existed ignores `talks`, sends every kind of conversation and has
 * no `title` or `message_count`; those are tidied up here so the screen still reads well while
 * the app and the server are updated one after the other.
 */
export async function listSavedChats(): Promise<SavedChat[]> {
  const rows = await apiFetch<Partial<SavedChat & { last_message: string }>[]>("/api/conversations/?talks=1");
  return rows
    .filter((r) => r.mode === "chat" || r.mode === "voice")
    .map((r) => ({
      id: r.id as number,
      mode: r.mode as SavedChat["mode"],
      title: r.title || r.last_message || (r.mode === "voice" ? "Speaking practice" : "Chat"),
      message_count: r.message_count ?? 0,
      updated_at: r.updated_at as string,
    }));
}

/**
 * Hands the chat the learner picked on the Saved chats screen to the Talk screen underneath it.
 * (The Talk screen stays in the stack, so going back reveals it rather than opening a second one.)
 */
let pending: number | null = null;
export const requestOpenChat = (id: number) => {
  pending = id;
};
export const takeOpenChatRequest = (): number | null => {
  const id = pending;
  pending = null;
  return id;
};

/** "Today, 14:05", "Yesterday", or "12 Dec": when the chat was last used. */
export function savedWhen(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000);
  if (days <= 0) return `Today, ${then.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  if (days === 1) return "Yesterday";
  return then.toLocaleDateString([], { day: "numeric", month: "short" });
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
