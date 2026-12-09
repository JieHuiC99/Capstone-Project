import { router, useLocalSearchParams, type Href } from "expo-router";
import { useMemo } from "react";

import { StudySession } from "@/components/study-session";
import { deckSource } from "@/lib/study-sources";

/**
 * FR-FSRS-16: a focused, Anki-style study session for one deck. It is the same screen as "Study
 * all due" (components/study-session.tsx); only the cards come from the deck's own session.
 */
export default function DeckStudyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deckId = Number(id);
  const source = useMemo(() => deckSource(deckId), [deckId]);
  return <StudySession source={source} backLabel="Back to the deck" onBack={() => router.replace(`/decks/${deckId}` as Href)} />;
}
