/**
 * Mini quests for the 3D worlds (14 Dec feedback): a short checklist that shows a first-time
 * visitor what they can do (tap words, talk to people, repeat their phrases) and ticks itself off.
 * Pure logic here; the card is in quest-card.tsx.
 */

import { useCallback, useMemo, useState } from "react";

export type QuestDef = {
  id: string;
  label: string;
  /** Shown under the next unfinished quest. */
  hint: string;
  /** How many different things count (default 1): "tap 3 things". */
  goal?: number;
};

/** Per quest, the distinct things done so far (so tapping the same sign twice counts once). */
export type QuestProgress = Record<string, string[]>;

export type QuestStatus = { def: QuestDef; count: number; goal: number; done: boolean };

/** Record one thing for a quest; returns the same object when it was already recorded. */
export function addKey(progress: QuestProgress, id: string, key: string): QuestProgress {
  const seen = progress[id] ?? [];
  if (seen.includes(key)) return progress;
  return { ...progress, [id]: [...seen, key] };
}

export function questStatus(defs: QuestDef[], progress: QuestProgress): QuestStatus[] {
  return defs.map((def) => {
    const goal = def.goal ?? 1;
    const count = Math.min(progress[def.id]?.length ?? 0, goal);
    return { def, count, goal, done: count >= goal };
  });
}

export const CAFE_QUESTS: QuestDef[] = [
  { id: "words", label: "Learn 3 words", hint: "Click or tap things around the café to see their words.", goal: 3 },
  { id: "barista", label: "Say hello to the barista", hint: "Walk up to the person behind the counter, then click them." },
  { id: "drill", label: "Repeat a customer's phrase", hint: "Walk up to a customer, listen, then say their phrase back." },
  { id: "order", label: "Order your drink and pay", hint: "Talk to the barista and follow the conversation to the end." },
];

export const STREET_QUESTS: QuestDef[] = [
  { id: "words", label: "Read 3 signs", hint: "Click or tap shop signs to see what they say.", goal: 3 },
  { id: "item", label: "Hold something", hint: "Pick an item from the bar at the bottom (keys 1–6) to see its word." },
  { id: "drill", label: "Repeat a passer-by's phrase", hint: "Walk up to someone, listen, then say their phrase back." },
  { id: "cafe", label: "Walk into the café", hint: "Go to the café door and click it to order a drink." },
];

/** The checklist state for one visit: `items` to show, `mark(id, key)` when the learner does something. */
export function useQuests(defs: QuestDef[]) {
  const [progress, setProgress] = useState<QuestProgress>({});
  const mark = useCallback((id: string, key: string = "1") => setProgress((p) => addKey(p, id, key)), []);
  const items = useMemo(() => questStatus(defs, progress), [defs, progress]);
  return { items, mark };
}
