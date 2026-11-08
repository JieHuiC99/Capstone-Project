import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ReviewsBarChart, ScoreLineChart, StateBar } from "@/components/charts";
import { Body, CenteredLoading, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { getStats, type Stats } from "@/lib/stats";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "–" : `${Math.round(value * 100)}%`;

/** Progress dashboard (FR-DASH-01, FR-DASH-02). */
export default function ProgressScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getStats(30)
        .then(setStats)
        .catch((e) => setError(errorMessage(e)));
    }, []),
  );

  if (!stats) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} />
      </Screen>
    ) : (
      <CenteredLoading />
    );
  }

  const ret = stats.retention;
  const reviewsTotal = stats.reviews_per_day.reduce((sum, d) => sum + d.count, 0);
  const mockPoints = stats.mock_tests.map((m) => ({
    date: m.date,
    percent: (100 * m.score) / m.max_score,
  }));

  return (
    <Screen>
      <Title>Your progress</Title>

      <View style={styles.tiles}>
        <Tile
          label="Readiness"
          value={stats.readiness.value === null ? "–" : `${stats.readiness.value}`}
          note="estimate, 0–100"
        />
        <Tile
          label="Measured recall"
          value={percent(ret.rate)}
          note={ret.n ? `n=${ret.n}, target ${percent(stats.desired_retention)}` : "no reviews yet"}
        />
        <Tile label="Due now" value={`${stats.cards.due_now}`} note={`${stats.cards.total} cards`} />
      </View>

      <Card title={`Reviews, last ${stats.days} days (${reviewsTotal})`}>
        <ReviewsBarChart data={stats.reviews_per_day} />
      </Card>

      <Card title="Recall of review cards">
        {ret.n ? (
          <>
            <Text style={styles.big}>{percent(ret.rate)}</Text>
            <Body>
              {ret.recalled} of {ret.n} reviews remembered (95% CI {percent(ret.ci95?.[0])}–
              {percent(ret.ci95?.[1])}). FSRS predicted {percent(ret.predicted_recall)}; your
              target is {percent(stats.desired_retention)}.
            </Body>
          </>
        ) : (
          <Body>Recall is measured once cards reach the Review stage, after a few days.</Body>
        )}
      </Card>

      <Card title="Cards by stage">
        <StateBar
          parts={[
            { label: "Learning", value: stats.cards.learning, color: "#F79009" },
            { label: "Review", value: stats.cards.review, color: "#12B76A" },
            { label: "Relearning", value: stats.cards.relearning, color: colors.danger },
          ]}
        />
        <Body>
          {stats.coverage.in_review} of {stats.coverage.items} {stats.coverage.level} words are in the
          Review stage ({percent(stats.coverage.rate)}).
        </Body>
      </Card>

      <Card title="Mock tests">
        {mockPoints.length ? (
          <ScoreLineChart points={mockPoints} />
        ) : (
          <Body>Take a mock test to see your scores here.</Body>
        )}
      </Card>

      <Card title="Speaking practice (30 days)">
        <Body>
          {stats.voice_practice.n
            ? `${stats.voice_practice.n} attempts, average score ${stats.voice_practice.mean_score}.`
            : "No speaking practice yet."}
        </Body>
      </Card>

      <Card title="How readiness is calculated">
        <Body>
          Coverage {percent(stats.readiness.components.coverage)} × 0.4, recall{" "}
          {percent(stats.readiness.components.retention)} × 0.3, latest mock{" "}
          {percent(stats.readiness.components.mock)} × 0.3 (missing parts are left out). It is an
          estimate, not a prediction of passing the JLPT.
        </Body>
      </Card>
    </Screen>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileNote}>{note}</Text>
    </View>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 2,
  },
  tileLabel: { fontSize: 12, color: colors.muted },
  tileValue: { fontSize: 22, fontWeight: "700", color: colors.text },
  tileNote: { fontSize: 11, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  big: { fontSize: 28, fontWeight: "700", color: colors.text },
});
