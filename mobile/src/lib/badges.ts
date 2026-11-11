import AsyncStorage from "@react-native-async-storage/async-storage";

/** FR-UI-05: a milestone computed by the server from the learner's own data. */
export type Badge = {
  id: string;
  title: string;
  description: string;
  icon: string; // an Ionicons line-icon name
  progress: number;
  target: number;
  earned: boolean;
};

/** Badges earned now that were not earned the last time the learner saw their badges. */
export function newlyEarned(badges: Badge[], seen: string[]): Badge[] {
  return badges.filter((b) => b.earned && !seen.includes(b.id));
}

const key = (userId: string) => `badges_seen_v1:${userId}`;

export async function seenBadges(userId: string): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    return raw ? (JSON.parse(raw) as string[]) : null; // null: first visit, nothing to celebrate yet
  } catch {
    return [];
  }
}

export async function markBadgesSeen(userId: string, badges: Badge[]) {
  const earned = badges.filter((b) => b.earned).map((b) => b.id);
  await AsyncStorage.setItem(key(userId), JSON.stringify(earned)).catch(() => undefined);
}
