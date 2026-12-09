import type { Deck } from "./decks";

/** Cards waiting right now across every deck: the number "Study all due" opens (each card is in one deck). */
export const dueTotal = (decks: Deck[]): number => decks.reduce((sum, d) => sum + d.counts.due_now, 0);
