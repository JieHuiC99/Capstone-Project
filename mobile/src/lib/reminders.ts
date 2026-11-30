import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/**
 * Review reminders (FR-FSRS-04): one local notification at the learner's
 * chosen time, on the first day cards will actually be due. Local
 * notifications only: no push service, no cost, and they work in Expo Go.
 * The schedule is refreshed whenever the app learns the due count.
 */
const CHANNEL_ID = "review-reminders";

/** Browsers have no scheduled local notifications in Expo; the web build skips reminders. */
const SUPPORTED = Platform.OS !== "web";

if (SUPPORTED) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function ensurePermission(): Promise<boolean> {
  if (!SUPPORTED) return false;
  if (Platform.OS === "android") {
    // Android 13+ shows the permission prompt only once a channel exists.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Review reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** "19:30" or "19:30:00" -> the next Date at that local time on or after `from`. */
export function nextReminderTime(time: string, from: Date): Date {
  const [hour, minute] = time.split(":").map(Number);
  const candidate = new Date(from);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate < from) candidate.setDate(candidate.getDate() + 1);
  return candidate;
}

/**
 * Replace any scheduled reminder with one for the first reminder time at which
 * at least one card is due. Returns the scheduled time, or null if none.
 */
export async function scheduleReviewReminder(options: {
  enabled: boolean;
  time: string | null;
  dueCount: number;
  nextDue: string | null;
}): Promise<Date | null> {
  if (!SUPPORTED) return null;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!options.enabled || !options.time) return null;
  const now = new Date();
  const earliestDue = options.dueCount > 0 ? now : options.nextDue ? new Date(options.nextDue) : null;
  if (!earliestDue) return null; // no cards at all yet
  if (!(await ensurePermission())) return null;

  const when = nextReminderTime(options.time, earliestDue > now ? earliestDue : now);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Time to review",
      body: "Your flashcards are ready. A few minutes now keeps them in memory.",
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
  });
  return when;
}

export const requestReminderPermission = ensurePermission;
