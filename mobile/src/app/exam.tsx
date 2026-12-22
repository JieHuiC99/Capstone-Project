import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useRef, useState, type ComponentRef } from "react";
import { Linking, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp, ProgressRing } from "@/components/motion";
import { Button, Card, Chip, ErrorMessage, Field, Grid, HeroBand, PressCard, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { saveDeckSettings } from "@/lib/deck-tools";
import { errorMessage } from "@/lib/api";
import { testHistory, type AttemptSummary } from "@/lib/cert";
import { attemptRows, countdown, pathSteps, type AttemptRow, type Badge } from "@/lib/exam-centre";
import { getExams, getPlan, listPapers, startPaper, weakPointCount, type ExamLayout, type PaperAttempt, type Plan } from "@/lib/exam";
import { EXAM_NAME } from "@/lib/languages";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { levelLabel } from "@/lib/profile";
import { getStats, readinessHelp, type Stats } from "@/lib/stats";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";


/** The page's top padding above the first block (phone 20, laptop 32): the scroll offset of a block. */
const PAGE_TOP = 32;
const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

/**
 * FR-CERT-03/04 (Phase 6): the Exam centre. A countdown to the exam, the readiness estimate, the
 * study pace, the path Mock exam → Past paper → Weak points, and every exam the learner has sat,
 * with pass or fail. All of it comes from the learner's own data; an empty account sees what to do
 * first instead of made-up numbers.
 */
export default function ExamScreen() {
  const { profile } = useProfile();
  const { columns } = useLayout();
  const language = profile?.target_language ?? "ja";
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const papersTop = useRef(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [exams, setExams] = useState<ExamLayout[]>([]);
  const [attempts, setAttempts] = useState<PaperAttempt[]>([]);
  const [mocks, setMocks] = useState<AttemptSummary[]>([]);
  const [weak, setWeak] = useState<number | null>(null);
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
    getStats(7)
      .then(setStats)
      .catch(() => setStats(null));
    getExams()
      .then((list) => {
        setExams(list);
        setChosen((c) => c ?? list.find((e) => e.levels.includes(profile?.level ?? "")) ?? list[0] ?? null);
      })
      .catch(() => setExams([]));
    listPapers()
      .then(setAttempts)
      .catch(() => setAttempts([]));
    testHistory()
      .then(setMocks)
      .catch(() => setMocks([]));
    weakPointCount()
      .then(setWeak)
      .catch(() => setWeak(null));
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

  // The exam the learner is working towards: the one that covers their level.
  const examName = exams.find((e) => e.levels.includes(profile?.level ?? ""))?.name ?? EXAM_NAME[language].replace(/^the /, "");
  const hero = countdown(plan?.days_left, plan?.exam_date ?? null, examName);
  const rows = attemptRows(mocks, attempts);
  const steps = pathSteps({ mocks, papers: attempts, weakCount: weak });
  const readiness = stats?.readiness.value ?? null;

  const openStep = (id: "mock" | "paper" | "weak") => {
    if (id === "mock") router.push("/cert" as Href);
    else if (id === "weak") router.push("/weak-points" as Href);
    else scroll.current?.scrollTo({ y: Math.max(0, papersTop.current + PAGE_TOP - 12), animated: true });
  };

  return (
    <Screen wide scrollRef={scroll}>
      <HeroBand
        eyebrow="Exam centre"
        title={hero.title}
        body={hero.body}
        emotion={hero.state === "today" ? "excited" : "encouraging"}
        action={{ title: "Take a mock exam", icon: "play", onPress: () => router.push("/cert" as Href) }}
        testID="exam-hero"
      />
      <ErrorMessage message={error} />

      <Grid columns={columns >= 2 ? 2 : 1} gap={16}>
        <FadeUp index={1}>
          <Card style={{ gap: 12, flex: 1 }} stamp>
            <Text style={styles.section}>Exam readiness</Text>
            <View style={styles.ringRow}>
              <ProgressRing value={(readiness ?? 0) / 100} size={104} stroke={11}>
                <Text style={styles.ringValue}>{readiness == null ? "–" : `${readiness}%`}</Text>
                <Text style={type.micro}>ready</Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 6 }}>
                <Part label="Words learned" value={stats?.readiness.components.coverage} />
                <Part label="Recall (10+ reviews)" value={stats?.readiness.components.retention} />
                <Part label="Latest mock exam" value={stats?.readiness.components.mock} />
              </View>
            </View>
            <Text style={type.micro}>
              {readiness == null
                ? "Learn a few words, review them, or take a mock exam to get your first estimate."
                : readinessHelp(language, levelLabel(profile?.level ?? ""), stats)}
            </Text>
          </Card>
        </FadeUp>

        <FadeUp index={2}>
          <Card style={{ gap: 12, flex: 1 }}>
            <Text style={styles.section}>Study pace</Text>
            <View style={styles.dateRow}>
              <View style={{ flex: 1 }}>
                <Field label="Exam date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-06" autoCapitalize="none" />
              </View>
              <Button title="Save" onPress={() => void saveDate(date.trim() || null)} />
            </View>
            {plan ? (
              <View style={{ gap: 4 }}>
                <Text style={styles.big}>
                  {plan.new_per_day} new cards a day · {plan.workload[0]?.reviews ?? 0} reviews due today
                </Text>
                <Text style={type.micro}>
                  {plan.words_started} of {plan.words_in_level} {plan.level} words started
                  {plan.days_left !== undefined && plan.days_left > 0
                    ? ` · predicted to know ${pct(plan.predicted_known_on_exam_day)} on exam day`
                    : ""}
                </Text>
                {plan.days_left !== undefined && plan.days_left > 0 ? (
                  <Text style={type.micro}>
                    Recall if you keep reviewing {pct(plan.recall_if_you_keep_reviewing)} · if you stop today{" "}
                    {pct(plan.recall_if_you_stop_today)}
                  </Text>
                ) : (
                  <Text style={type.micro}>Set the date to see how much you are likely to remember on the day.</Text>
                )}
              </View>
            ) : null}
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
        </FadeUp>
      </Grid>

      <FadeUp index={3} style={{ gap: 10 }}>
        <Text style={styles.section}>Your path to exam day</Text>
        <View style={[styles.path, columns >= 2 && styles.pathRow]}>
          {steps.map((step, i) => (
            <View key={step.id} style={styles.pathItem}>
              <View style={styles.pathCard}>
                <PressCard
                  onPress={() => openStep(step.id)}
                  accessibilityLabel={`Step ${i + 1}: ${step.title}. ${step.status}`}
                >
                  <View style={styles.stepHead}>
                    <View style={[styles.stepNumber, step.done && styles.stepDone]}>
                      {step.done ? (
                        <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                      ) : (
                        <Text style={styles.stepNumberText}>{i + 1}</Text>
                      )}
                    </View>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                  </View>
                  <Text style={type.micro}>{step.line}</Text>
                  <Text style={styles.stepStatus}>{step.status}</Text>
                </PressCard>
              </View>
              {columns >= 2 && i < steps.length - 1 ? <Ionicons name="arrow-forward" size={20} color={palette.muted} /> : null}
            </View>
          ))}
        </View>
      </FadeUp>

      <View onLayout={(e: LayoutChangeEvent) => (papersTop.current = e.nativeEvent.layout.y)}>
        <FadeUp index={4} style={{ gap: 10 }}>
          <Text style={styles.section}>Official past papers</Text>
          <Text style={type.body}>
            Download a paper from the exam board&apos;s own site, then use Lotl as your timed answer sheet. Lotl marks it
            with the official pass rules and stores only your answers, never the questions.
          </Text>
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
      </View>

      {rows.length ? (
        <FadeUp index={5} style={{ gap: 8 }}>
          <Text style={styles.section}>Exams you have sat</Text>
          {rows.map((row) => (
            <HistoryRow key={row.key} row={row} />
          ))}
        </FadeUp>
      ) : (
        <Lotl emotion="encouraging" size="sm" say={LOTL_LINES.firstPaper} decorative />
      )}
    </Screen>
  );
}

function HistoryRow({ row }: { row: AttemptRow }) {
  return (
    <PressCard
      onPress={() => router.push({ pathname: row.target.pathname, params: { id: String(row.target.id) } } as Href)}
      accessibilityLabel={`${row.title}, ${row.subtitle}`}
    >
      <View style={styles.paperRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.examName}>{row.title}</Text>
          <Text style={type.micro}>{row.subtitle}</Text>
        </View>
        <StatusBadge badge={row.badge} />
        <Text style={styles.score}>{row.score}</Text>
      </View>
    </PressCard>
  );
}

function StatusBadge({ badge }: { badge: Badge }) {
  if (badge === "pass") return <Chip label="Pass" tone="turquoise" icon="checkmark" />;
  if (badge === "notyet") return <Chip label="Not yet" tone="sun" />;
  if (badge === "progress") return <Chip label="In progress" />;
  return null;
}

/** One component of the readiness estimate as a small labelled bar. */
function Part({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <View style={{ gap: 3 }} accessible accessibilityLabel={`${label}: ${value == null ? "not yet" : pct(value)}`}>
      <View style={styles.partRow}>
        <Text style={type.micro}>{label}</Text>
        <Text style={styles.partValue}>{pct(value)}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round((value ?? 0) * 100)}%` }]} />
      </View>
    </View>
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
  ringRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  ringValue: { fontFamily: fonts.black, fontSize: 22, color: palette.ink },
  big: { fontFamily: fonts.black, fontSize: 18, color: palette.roseDeep },
  message: { fontFamily: fonts.semibold, color: palette.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  examName: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  paperRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  score: { fontFamily: fonts.bold, color: palette.roseDeep, minWidth: 48, textAlign: "right" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 64 },
  barCol: { flex: 1, justifyContent: "flex-end" },
  barNew: { backgroundColor: palette.turquoise, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barReview: { backgroundColor: palette.rose },
  partRow: { flexDirection: "row", justifyContent: "space-between" },
  partValue: { fontFamily: fonts.bold, fontSize: 13, color: palette.ink },
  track: { height: 7, borderRadius: 4, backgroundColor: palette.roseSoft, overflow: "hidden" },
  fill: { height: 7, borderRadius: 4, backgroundColor: palette.rose },
  path: { gap: 10, flexDirection: "column" },
  pathRow: { flexDirection: "row" },
  pathItem: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  pathCard: { flex: 1, minWidth: 0 },
  stepHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: palette.roseSoft, alignItems: "center", justifyContent: "center" },
  stepDone: { backgroundColor: palette.success },
  stepNumberText: { fontFamily: fonts.black, fontSize: 14, color: palette.roseDeep },
  stepTitle: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  stepStatus: { fontFamily: fonts.bold, fontSize: 13, color: palette.roseDeep },
});
