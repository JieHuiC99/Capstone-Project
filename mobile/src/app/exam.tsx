import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp, ProgressRing } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Field, PressCard, Screen } from "@/components/ui";
import { saveDeckSettings } from "@/lib/anki";
import { errorMessage } from "@/lib/api";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { getExams, getPlan, listPapers, startPaper, type ExamLayout, type PaperAttempt, type Plan } from "@/lib/exam";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

/** FR-CERT-03/04: the exam centre: exam-date plan, official past papers and mock tests. */
export default function ExamScreen() {
  const { profile } = useProfile();
  const language = profile?.target_language ?? "ja";
  const [plan, setPlan] = useState<Plan | null>(null);
  const [exams, setExams] = useState<ExamLayout[]>([]);
  const [attempts, setAttempts] = useState<PaperAttempt[]>([]);
  const [date, setDate] = useState("");
  const [label, setLabel] = useState("");
  const [chosen, setChosen] = useState<ExamLayout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getPlan()
      .then((p) => {
        setPlan(p);
        setDate(p.exam_date ?? "");
      })
      .catch((e) => setError(errorMessage(e)));
    getExams()
      .then((list) => {
        setExams(list);
        setChosen((c) => c ?? list.find((e) => e.levels.includes(profile?.level ?? "")) ?? list[0] ?? null);
      })
      .catch(() => setExams([]));
    listPapers()
      .then(setAttempts)
      .catch(() => setAttempts([]));
  }, [profile?.level]);
  useFocusEffect(load);

  async function saveDate(value: string | null) {
    setError(null);
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      setError("Write the date as YYYY-MM-DD, e.g. 2026-12-06.");
      return;
    }
    try {
      await saveDeckSettings(language, { exam_date: value });
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function applyPace(needed: number) {
    try {
      await saveDeckSettings(language, { new_per_day: needed });
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function start() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const attempt = await startPaper(chosen.id, label.trim() || `${chosen.name} paper`);
      router.push(`/paper/${attempt.id}` as Href);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Exam centre</Eyebrow>
        <Text style={type.h1}>Get ready for exam day</Text>
        <Body>Plan your pace from your memory model, and practise on real past papers from the exam board.</Body>
      </FadeUp>

      <Card stamp style={{ gap: 12 }}>
        <Text style={styles.section}>Your exam date</Text>
        <View style={styles.dateRow}>
          <View style={{ flex: 1 }}>
            <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-06" autoCapitalize="none" />
          </View>
          <Button title="Save" onPress={() => void saveDate(date.trim() || null)} />
        </View>
        {plan?.exam_date && plan.days_left !== undefined ? (
          <View style={styles.planRow}>
            <ProgressRing value={plan.predicted_known_on_exam_day ?? 0} size={104} stroke={11}>
              <Text style={styles.ringValue}>{pct(plan.predicted_known_on_exam_day)}</Text>
              <Text style={type.micro}>known</Text>
            </ProgressRing>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.big}>{plan.days_left} days left</Text>
              <Text style={type.micro}>
                {plan.words_started} of {plan.words_in_level} {plan.level} words started · coverage on exam day{" "}
                {pct(plan.coverage_on_exam_day)}
              </Text>
              <Text style={type.micro}>
                Recall if you keep reviewing {pct(plan.recall_if_you_keep_reviewing)} · if you stop today{" "}
                {pct(plan.recall_if_you_stop_today)}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={type.micro}>Set the date to see what FSRS predicts you will know on the day.</Text>
        )}
        {plan?.message ? <Text style={styles.message}>{plan.message}</Text> : null}
        {plan?.new_per_day_needed && plan.new_per_day_needed > plan.new_per_day ? (
          <Button
            title={`Use ${plan.new_per_day_needed} new cards a day`}
            variant="accent"
            onPress={() => void applyPace(plan.new_per_day_needed!)}
          />
        ) : null}
        {plan ? <Workload plan={plan} /> : null}
      </Card>

      <FadeUp index={1} style={{ gap: 10 }}>
        <Text style={styles.section}>Official past papers</Text>
        <Body>
          Download a paper from the exam board&apos;s own site, then use Lotl as your timed answer sheet. Lotl marks it
          with the official pass rules and stores only your answers, never the questions.
        </Body>
        <View style={styles.chips}>
          {exams.map((e) => (
            <Chip key={e.id} label={e.name} selected={chosen?.id === e.id} onPress={() => setChosen(e)} />
          ))}
        </View>
        {chosen ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.examName}>{chosen.name}</Text>
            {chosen.sections.map((s) => (
              <Text key={s.id} style={type.micro}>
                {s.name}: {s.minutes} min · {s.questions} questions
              </Text>
            ))}
            <Button title="Get the official paper" variant="secondary" icon="open-outline" onPress={() => void Linking.openURL(chosen.url)} />
            <Text style={type.micro}>{chosen.url_label}</Text>
            <Field label="Which paper? (e.g. year or test number)" value={label} onChangeText={setLabel} />
            <Button title="Start the answer sheet" onPress={start} loading={busy} />
            <Text style={type.micro}>{chosen.note}</Text>
          </Card>
        ) : null}
      </FadeUp>

      <ErrorMessage message={error} />

      {attempts.length ? (
        <FadeUp index={2} style={{ gap: 8 }}>
          <Text style={styles.section}>Your papers</Text>
          {attempts.map((a) => (
            <PressCard key={a.id} onPress={() => router.push(`/paper/${a.id}` as Href)} accessibilityLabel={a.label}>
              <View style={styles.paperRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.examName}>{a.label}</Text>
                  <Text style={type.micro}>
                    {a.exam_name} · {new Date(a.created_at).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={styles.score}>
                  {a.result ? `${a.result.total}/${a.result.total_max}` : "In progress"}
                </Text>
              </View>
            </PressCard>
          ))}
        </FadeUp>
      ) : (
        <Lotl emotion="encouraging" size="sm" say={LOTL_LINES.firstPaper} decorative />
      )}

      <Button title="Quick mock test (Lotl's own questions)" variant="secondary" onPress={() => router.push("/cert" as Href)} />
    </Screen>
  );
}

/** Reviews due on each of the next 14 days, plus the new cards per day (FR-CERT-04). */
function Workload({ plan }: { plan: Plan }) {
  const max = Math.max(1, ...plan.workload.map((d) => d.reviews + d.new));
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`Reviews due over the next 14 days: ${plan.workload.map((d) => d.reviews).join(", ")}`}>
      <Text style={type.micro}>Daily workload: reviews due plus {plan.new_per_day} new</Text>
      <View style={styles.bars}>
        {plan.workload.map((d) => (
          <View key={d.date} style={styles.barCol}>
            <View style={[styles.barNew, { height: Math.round((60 * d.new) / max) }]} />
            <View style={[styles.barReview, { height: Math.round((60 * d.reviews) / max) }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  dateRow: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  planRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  ringValue: { fontFamily: fonts.black, fontSize: 22, color: palette.ink },
  big: { fontFamily: fonts.black, fontSize: 20, color: palette.roseDeep },
  message: { fontFamily: fonts.semibold, color: palette.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  examName: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  paperRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  score: { fontFamily: fonts.bold, color: palette.roseDeep },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 64 },
  barCol: { flex: 1, justifyContent: "flex-end" },
  barNew: { backgroundColor: palette.turquoise, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barReview: { backgroundColor: palette.rose },
});
