import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ScoreLineChart } from "@/components/charts";
import { FadeUp } from "@/components/motion";
import { Card, CenteredLoading, Chip, ErrorMessage, HeroBand, PressCard, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { getExamInfo, startTest, testHistory, type AttemptSummary, type ExamInfo } from "@/lib/cert";
import { scoreHistory } from "@/lib/mock-exam";
import { fonts, palette, type } from "@/theme";

/**
 * The mock test's cover page (FR-CERT-01, Phase 6): the real exam's name, its sections, the time
 * limit and the pass mark, then "Begin the exam". Below it, the score history and past tests.
 */
export default function CertHomeScreen() {
  const [info, setInfo] = useState<ExamInfo | null>(null);
  const [history, setHistory] = useState<AttemptSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getExamInfo()
      .then(setInfo)
      .catch((e) => setError(errorMessage(e)));
    testHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);
  useFocusEffect(load);

  async function begin() {
    setStarting(true);
    setError(null);
    try {
      const attempt = await startTest();
      router.push({ pathname: "/cert/[id]", params: { id: String(attempt.id) } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  }

  if (!info) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={load} />
      </Screen>
    ) : (
      <CenteredLoading label="Preparing the exam…" />
    );
  }

  const total = info.sections.reduce((sum, s) => sum + s.questions, 0);
  const points = scoreHistory(history);
  return (
    <Screen>
      <HeroBand
        eyebrow="Mock test"
        title={`${info.name} mock exam`}
        body="A timed practice exam in the style of the real one: one question at a time, scored when you finish."
        emotion="encouraging"
        action={{ title: starting ? "Opening the exam…" : "Begin the exam", icon: "play", onPress: begin, disabled: starting }}
        testID="exam-cover"
      />
      <ErrorMessage message={error} />

      <FadeUp index={1}>
        <Card style={{ gap: 12 }}>
          <Text style={styles.section}>Exam rules</Text>
          <View style={styles.facts}>
            <Fact icon="time-outline" label="Time limit" value={`${info.minutes} min`} />
            <Fact icon="list-outline" label="Questions" value={String(total)} />
            <Fact
              icon="ribbon-outline"
              label="Pass mark"
              value={info.pass_percent === null ? "None published" : `${info.pass_percent}%`}
            />
          </View>
          <View style={styles.rows}>
            {info.sections.map((s, i) => (
              <View key={s.id} style={styles.row}>
                <Text style={styles.rowIndex}>{i + 1}</Text>
                <Text style={styles.rowName}>{s.name}</Text>
                <Text style={styles.rowCount}>
                  {s.questions} question{s.questions === 1 ? "" : "s"}
                </Text>
              </View>
            ))}
          </View>
          <Text style={type.micro}>
            The timer starts when the exam opens and the test is submitted when it runs out. {info.note}
          </Text>
        </Card>
      </FadeUp>

      {points.length ? (
        <FadeUp index={2}>
          <Card style={{ gap: 8 }}>
            <Text style={styles.section}>Your scores</Text>
            <ScoreLineChart points={points} />
            <Text style={type.micro}>Each point is the share of questions you got right in a finished mock exam.</Text>
          </Card>
        </FadeUp>
      ) : null}

      {history.length ? (
        <FadeUp index={3} style={{ gap: 8 }}>
          <Text style={styles.section}>Past exams</Text>
          {history.map((attempt) => (
            <PressCard
              key={attempt.id}
              onPress={() => router.push({ pathname: "/cert/[id]", params: { id: String(attempt.id) } })}
              accessibilityLabel={`Mock exam ${attempt.level}, ${attempt.percent ?? "unmarked"} percent`}
            >
              <View style={styles.past}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{attempt.level}</Text>
                  <Text style={type.micro}>{new Date(attempt.submitted_at ?? attempt.started_at).toLocaleDateString()}</Text>
                </View>
                {attempt.passed === true ? <Chip label="Pass" tone="turquoise" icon="checkmark" /> : null}
                {attempt.passed === false ? <Chip label="Not yet" tone="sun" /> : null}
                <Text style={styles.pastScore}>
                  {Number(attempt.score)} / {Number(attempt.max_score)}
                </Text>
              </View>
            </PressCard>
          ))}
        </FadeUp>
      ) : null}
    </Screen>
  );
}

function Fact({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Ionicons name={icon} size={20} color={palette.roseDeep} />
      <Text style={styles.factValue}>{value}</Text>
      <Text style={type.micro}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  facts: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  fact: { flex: 1, minWidth: 84, alignItems: "center", gap: 2, backgroundColor: palette.roseSoft, borderRadius: 16, padding: 12 },
  factValue: { fontFamily: fonts.black, fontSize: 20, color: palette.ink },
  rows: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: palette.line },
  rowIndex: { width: 24, fontFamily: fonts.black, fontSize: 16, color: palette.rose, textAlign: "center" },
  rowName: { flex: 1, fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  rowCount: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted },
  past: { flexDirection: "row", alignItems: "center", gap: 10 },
  pastScore: { fontFamily: fonts.bold, fontSize: 17, color: palette.roseDeep },
});
