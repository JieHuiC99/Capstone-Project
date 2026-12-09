import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";

import { StudySession } from "@/components/study-session";
import type { CustomMode } from "@/lib/anki";
import { dueSource } from "@/lib/study-sources";

/**
 * "Study all due" (FR-FSRS-01) and one-off custom study (FR-FSRS-11), on the same Anki-style study
 * screen as every deck: `/study`, or `/study?custom=ahead&days=3`, `/study?custom=tag&tag=mistake`.
 */
export default function StudyAllScreen() {
  const params = useLocalSearchParams<{ custom?: CustomMode; days?: string; tag?: string }>();
  const source = useMemo(
    () => dueSource({ custom: params.custom, days: params.days ? Number(params.days) : undefined, tag: params.tag }),
    [params.custom, params.days, params.tag],
  );
  return <StudySession source={source} backLabel="Back to my decks" onBack={() => router.navigate("/review")} />;
}
