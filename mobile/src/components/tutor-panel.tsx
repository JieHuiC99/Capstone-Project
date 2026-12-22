import { Text } from "react-native";

import { Card } from "@/components/ui";
import type { LearnerSummary } from "@/lib/tutoring";
import { type } from "@/theme";

/** FR-LIVE-04: only the scopes the learner shares (the server leaves the others out). */
export function TutorPanel({ panel }: { panel: LearnerSummary }) {
  const { progress } = panel;
  const rate = progress?.retention.rate ?? null; // null until the learner has enough reviews
  return (
    <Card style={{ gap: 4 }}>
      <Text style={type.h3}>What your learner shares</Text>
      {progress ? (
        <Text style={type.body}>
          {`Streak ${progress.streak} ${progress.streak === 1 ? "day" : "days"}`}
          {rate !== null ? ` · retention ${Math.round(rate * 100)}%` : ""}
        </Text>
      ) : null}
      {panel.weak_points ? <Text style={type.body}>Weak points shared</Text> : null}
      {panel.exam_results ? <Text style={type.body}>Exam results shared</Text> : null}
      {!progress && !panel.weak_points && !panel.exam_results ? (
        <Text style={type.body}>Nothing is shared right now.</Text>
      ) : null}
    </Card>
  );
}
