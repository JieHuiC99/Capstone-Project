/**
 * Everything Lotl says in a speech bubble (docs/brand/README.md). Lines stay at 8 words or fewer
 * and live here, in one place, so other interface languages can be added later.
 */
export const LOTL_LINES = {
  welcome: "Hi, I'm Lotl!",
  welcomeBack: "Welcome back! Missed you.",
  goalMet: "Goal met. Brilliant!",
  listening: "I'm listening…",
  thinking: "Let me think…",
  didNotCatch: "Sorry, I didn't catch that.",
  keepGoing: "Nearly! Let's fix it together.",
  correct: "Yes! That's right.",
  wrong: "Oops, not quite.",
  onARoll: "You're on a roll!",
  nothingDue: "Nothing due. Rest a little!",
  sessionDone: "All done for now!",
  passed: "You passed!",
  lessonDone: "Lesson complete!",
  notFound: "Hmm, this page isn't here.",
  firstPaper: "Try your first real paper!",
  listenFirst: "Listen first…",
  arLook: "Point me at things around you!",
  arHunt: "Can you find this one?",
  arFound: "You found it!",
  arHint: "Here's a clue.",
  arGaveUp: "No worries, we'll meet again.",
  arNotSeen: "I haven't spotted it yet.",
  arSay: "Say what you see!",
  arHuntDone: "Hunt complete. Great looking!",
  arNothingToHunt: "Nothing to hunt right now.",
  arTapAnything: "Tap anything, I'll name it!",
  arNotSure: "Hmm, I'm not sure…",
  arSaved: "Saved to your deck!",
} as const;

export type LotlLine = keyof typeof LOTL_LINES;

/**
 * True when the learner is back after 2 or more days without reviews and hasn't reviewed today.
 * `reviewsPerDay` covers only the recent window the stats return, so a learner with cards but no
 * reviews anywhere in that window has also been away (`hasHistory`). A brand-new learner hasn't.
 */
export function cameBack(
  reviewsPerDay: { date: string; count: number }[],
  todayReviews: number,
  today: string,
  hasHistory: boolean,
): boolean {
  if (todayReviews > 0 || !hasHistory) return false;
  const before = reviewsPerDay.filter((d) => d.date < today && d.count > 0).map((d) => d.date);
  if (before.length === 0) return true; // nothing in the whole window
  const last = before.sort().at(-1)!;
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 86_400_000);
  return days >= 3; // last review 3+ days ago = 2+ full days missed
}
