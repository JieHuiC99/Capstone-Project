import { customStudy, type CustomMode } from "./deck-tools";
import { completionKind, getSession, type DeckCounts } from "./decks";
import { cachedQueue, cacheQueue, isOffline, syncPending } from "./offline";
import { getDueQueue, type ReviewCard } from "./reviews";

/**
 * Where a study session gets its cards (Phase 6, one flashcard study screen for Review and
 * Decks). A source loads a batch; the same screen (components/study-session.tsx) then runs it with
 * the same FSRS rating, offline queue and keys, whatever the source.
 */
export type StudyBatch = {
  cards: ReviewCard[];
  /** Served from the cache on this device, because the server could not be reached. */
  offline?: boolean;
  /** A deck session: the deck's name and fresh counts, which decide how the session ends. */
  deck?: { name: string; counts: DeckCounts; newLeftToday: number };
  /** A line to show above the card, e.g. for custom study. */
  banner?: string;
};

export type StudySource = {
  /** Changes when the session should start over (another deck, another custom mode). */
  id: string;
  load: () => Promise<StudyBatch>;
};

export type CustomOptions = { custom?: CustomMode; days?: number; tag?: string };

/**
 * Everything due now (FR-FSRS-01), or a one-off custom session (FR-FSRS-11). Ratings queued while
 * offline are sent first; with no connection the last cached queue is used (FR-FSRS-05).
 */
export function dueSource({ custom, days, tag }: CustomOptions = {}): StudySource {
  return {
    id: `due:${custom ?? ""}:${days ?? ""}:${tag ?? ""}`,
    async load() {
      try {
        await syncPending(); // send ratings made offline before fetching the queue
        if (custom) {
          const session = await customStudy(custom, { days, tag });
          return { cards: session.cards, banner: "Custom study: these reviews still update FSRS normally." };
        }
        const data = await getDueQueue();
        void cacheQueue(data.cards);
        return { cards: data.cards };
      } catch (e) {
        if (!isOffline(e)) throw e;
        return { cards: await cachedQueue(), offline: true };
      }
    },
  };
}

/** One deck's study session (FR-FSRS-16): its due, learning and new cards for today. */
export function deckSource(deckId: number): StudySource {
  return {
    id: `deck:${deckId}`,
    async load() {
      await syncPending().catch(() => undefined); // so the session's counts include queued ratings
      const session = await getSession(deckId);
      return {
        cards: session.cards,
        deck: { name: session.deck.name, counts: session.deck.counts, newLeftToday: session.new_left_today },
      };
    },
  };
}

export type EndingKind = "more" | "done-today" | "deck-complete";
export type Ending = { kind: EndingKind; counts?: DeckCounts };

/**
 * How a session ends, from a fresh load once the queue is used up. More cards waiting means
 * "more"; a deck with none left says whether it is done for today or fully learnt; the due queue
 * has no "complete" ending, only "nothing more due".
 */
export function endingFor(batch: Pick<StudyBatch, "cards" | "deck">): Ending {
  if (batch.cards.length > 0) return { kind: "more", counts: batch.deck?.counts };
  if (batch.deck) return { kind: completionKind(batch.deck.counts, batch.deck.newLeftToday), counts: batch.deck.counts };
  return { kind: "done-today" };
}

/** The headline and line of the ending screen. `reviewed` is how many cards this visit rated. */
export function endingText(ending: Ending, reviewed: number, isDeck: boolean): { headline: string; line: string } {
  if (ending.kind === "deck-complete") {
    return {
      headline: "Every card in this deck is learnt",
      line: "All cards have reached review. FSRS will bring each one back just before you would forget it.",
    };
  }
  if (ending.kind === "more") {
    return { headline: "Session finished", line: "More cards are waiting: keep going, or come back later." };
  }
  const later = ending.counts?.due_today ?? 0;
  if (isDeck) {
    return {
      headline: "Nothing more due today",
      line: `You're done for today.${later ? ` ${later} card${later === 1 ? "" : "s"} come back later today.` : " New cards unlock tomorrow."}`,
    };
  }
  return reviewed
    ? { headline: "Session complete!", line: "FSRS has scheduled each card for just before you would forget it." }
    : { headline: "Nothing due right now", line: "Come back later: cards appear when FSRS predicts you are about to forget them." };
}
