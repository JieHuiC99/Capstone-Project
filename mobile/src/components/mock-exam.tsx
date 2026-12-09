import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ActionSheet } from "@/components/action-sheet";
import { ScoreLineChart } from "@/components/charts";
import { FadeUp, ProgressRing } from "@/components/motion";
import { Button, Card, Chip, ErrorMessage, HeroBand } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { addMissedCards, type AttemptSummary, type CertAttempt, type Question, type ResultItem } from "@/lib/cert";
import { clock } from "@/lib/exam";
import { ANSWER_PLACEHOLDER } from "@/lib/languages";
import {
  deadlineFor,
  loadRun,
  navState,
  remainingSeconds,
  saveRun,
  scoreHistory,
  sectionGroups,
  sectionPosition,
  unansweredCount,
  verdict,
  WARN_SECONDS,
  type Answers,
  type NavState,
  type Run,
} from "@/lib/mock-exam";
import type { LanguageCode } from "@/lib/profile";
import { fonts, palette, radius, type } from "@/theme";

/** Pure helper (tested): the countdown's spoken label, "3 minutes 5 seconds left". */
export function clockLabel(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m} minute${m === 1 ? "" : "s"} ${s} second${s === 1 ? "" : "s"} left`;
}

// --- the exam being sat ------------------------------------------------------------------

type RunnerProps = {
  attempt: CertAttempt;
  language: LanguageCode;
  /** Send the answers; resolves true when they were scored (false: try again). */
  onSubmit: (answers: Answers) => Promise<boolean>;
  error?: string | null;
};

/**
 * The mock exam in progress (Phase 6): a countdown from the exam's time limit, one question at a
 * time, a navigator to jump about, and automatic submission when the time runs out. The start
 * time and the answers are kept on the device, so a reload does not reset the clock.
 */
export function ExamRunner({ attempt, language, onSubmit, error }: RunnerProps) {
  const { exam, questions } = attempt;
  const { wide } = useLayout();
  const [run, setRun] = useState<Run | null>(null);
  const [current, setCurrent] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    let live = true;
    void loadRun(attempt.id).then((saved) => {
      if (!live) return;
      const fresh = saved ?? { beganAt: Date.now(), answers: {} };
      if (!saved) void saveRun(attempt.id, fresh);
      setRun(fresh);
    });
    return () => {
      live = false;
    };
  }, [attempt.id]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const names = useMemo(() => Object.fromEntries(exam.sections.map((s) => [s.id, s.name])), [exam.sections]);
  const groups = useMemo(() => sectionGroups(questions, names), [questions, names]);
  const remaining = run ? remainingSeconds(deadlineFor(run.beganAt, exam.minutes), now) : exam.minutes * 60;
  const timeUp = run !== null && remaining === 0;
  const answers = run?.answers ?? {};
  const question = questions[current];
  const blank = unansweredCount(questions, answers);

  const submit = useCallback(async () => {
    if (!run || sent.current) return;
    sent.current = true;
    setConfirm(false);
    setSending(true);
    const ok = await onSubmit(run.answers).catch(() => false);
    setSending(false);
    if (!ok) sent.current = false; // the answers are still here: the learner can try again
  }, [run, onSubmit]);

  // Time is up: the test is sent as it stands.
  useEffect(() => {
    if (timeUp) void submit();
  }, [timeUp, submit]);

  const answer = useCallback(
    (id: string, value: number | string) => {
      if (!run || timeUp) return;
      const next = { ...run, answers: { ...run.answers, [id]: value } };
      setRun(next);
      void saveRun(attempt.id, next);
    },
    [run, timeUp, attempt.id],
  );

  const go = useCallback((index: number) => setCurrent(Math.max(0, Math.min(questions.length - 1, index))), [questions.length]);

  // Web: arrow keys move between questions, 1-4 choose an option.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
      else if (question && "options" in question && ["1", "2", "3", "4"].includes(e.key)) {
        const index = Number(e.key) - 1;
        if (index < question.options.length) answer(question.id, index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, go, answer, question]);

  if (!run) return null;
  const position = sectionPosition(groups, current);
  const last = current === questions.length - 1;
  const urgent = remaining <= WARN_SECONDS;

  const finish = () => (blank > 0 ? setConfirm(true) : void submit());

  const navigator = (
    <View testID="question-navigator">
    <Card style={{ gap: 12 }}>
      <Text style={styles.section}>Questions</Text>
      {groups.map((group) => (
        <View key={group.id} style={{ gap: 6 }}>
          <Text style={type.micro}>{group.name}</Text>
          <View style={styles.dots}>
            {group.indexes.map((index) => {
              const state = navState(questions, answers, index, current);
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`Question ${index + 1}, ${state === "open" ? "not answered" : state}`}
                  onPress={() => go(index)}
                  style={[styles.dot, DOT[state].box]}
                >
                  <Text style={[styles.dotText, DOT[state].text]}>{index + 1}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Text style={type.micro}>
        {blank === 0 ? "Every question has an answer." : `${blank} question${blank === 1 ? "" : "s"} not answered yet.`}
      </Text>
      <Button title="Finish the exam" variant="secondary" icon="flag-outline" onPress={finish} loading={sending} />
    </Card>
    </View>
  );

  return (
    <>
      <View style={styles.bar}>
        <View style={{ flex: 1 }}>
          <Text style={type.eyebrow}>{exam.name} mock exam</Text>
          <Text style={styles.sectionName}>{position ? position.group.name : ""}</Text>
        </View>
        <View
          style={[styles.clock, urgent && styles.clockUrgent]}
          accessibilityRole="timer"
          accessibilityLabel={clockLabel(remaining)}
          testID="exam-clock"
        >
          <Ionicons name="time-outline" size={18} color={urgent ? palette.danger : palette.ink} />
          <Text style={[styles.clockText, urgent && { color: palette.danger }]}>{clock(remaining)}</Text>
        </View>
      </View>

      {timeUp ? (
        <Card tint={palette.warnSoft} style={{ borderColor: palette.warnLine }}>
          <Text style={styles.section}>Time&apos;s up</Text>
          <Text style={type.body}>
            {sending ? "Sending your answers…" : "The exam is over. Your answers are saved here: send them to see the result."}
          </Text>
          {!sending ? <Button title="Send my answers" onPress={() => void submit()} /> : null}
        </Card>
      ) : null}

      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={{ flex: 1, gap: 12 }}>
          <FadeUp key={question.id}>
            <Card style={{ gap: 12 }}>
              <Text style={type.micro}>
                {position ? `${position.group.name}: question ${position.position} of ${position.total}` : ""} · {current + 1} of{" "}
                {questions.length} overall
              </Text>
              {question.type === "reading" && question.passage ? (
                <View style={styles.passage}>
                  <Text style={styles.passageText}>{question.passage}</Text>
                </View>
              ) : null}
              <Text style={styles.prompt}>{question.prompt}</Text>
              <QuestionInput
                question={question}
                value={answers[question.id]}
                disabled={timeUp}
                placeholder={ANSWER_PLACEHOLDER[language]}
                onChange={(value) => answer(question.id, value)}
              />
            </Card>
          </FadeUp>

          <ErrorMessage message={error} />

          <View style={styles.nav}>
            <View style={{ flex: 1 }}>
              <Button title="Previous" variant="secondary" icon="arrow-back" disabled={current === 0} onPress={() => go(current - 1)} />
            </View>
            <View style={{ flex: 1 }}>
              {last ? (
                <Button title="Finish" icon="flag" onPress={finish} loading={sending} disabled={timeUp} />
              ) : (
                <Button title="Next" icon="arrow-forward" onPress={() => go(current + 1)} />
              )}
            </View>
          </View>
          {Platform.OS === "web" && wide ? (
            <Text style={[type.micro, { textAlign: "center" }]}>Keys: ← → move between questions, 1–4 choose an answer.</Text>
          ) : null}
        </View>
        <View style={wide ? styles.sideColumn : undefined}>{navigator}</View>
      </View>

      <ActionSheet
        visible={confirm}
        title="Finish the exam?"
        body={`${blank} question${blank === 1 ? " is" : "s are"} still blank. Blank answers score no points.`}
        actions={[
          { label: "Submit now", icon: "flag", variant: "primary", onPress: () => void submit() },
          { label: "Keep going", onPress: () => setConfirm(false) },
        ]}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}

/** The answer area of one question: option buttons, or a text box for a translation. */
function QuestionInput({
  question,
  value,
  disabled,
  placeholder,
  onChange,
}: {
  question: Question;
  value: number | string | undefined;
  disabled?: boolean;
  placeholder: string;
  onChange: (value: number | string) => void;
}) {
  if (question.type === "free_text") {
    return (
      <TextInput
        style={styles.input}
        value={String(value ?? "")}
        onChangeText={onChange}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        maxLength={120}
        accessibilityLabel="Your translation"
      />
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {question.options.map((option, i) => {
        const chosen = value === i;
        return (
          <Pressable
            key={i}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ selected: chosen, disabled }}
            disabled={disabled}
            onPress={() => onChange(i)}
            style={[styles.option, chosen && styles.optionChosen]}
          >
            <Text style={styles.optionKey}>{i + 1}</Text>
            <Text style={styles.optionText}>{option}</Text>
            {chosen ? <Ionicons name="checkmark-circle" size={20} color={palette.rose} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// --- the result ----------------------------------------------------------------------------

/**
 * The result of a finished mock exam (Phase 6): pass or not yet, the score of each section, the
 * score history, the question-by-question review, and "Review the ones you missed", which saves
 * every missed question as a flashcard.
 */
export function MockResultView({ attempt, history }: { attempt: CertAttempt; history: AttemptSummary[] }) {
  const result = attempt.result;
  const items = useMemo(() => new Map((attempt.breakdown ?? []).map((r) => [r.id, r])), [attempt.breakdown]);
  const [cards, setCards] = useState<{ missed: number; added: number; already: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!result) return null;
  const v = verdict(result);
  const missed = (attempt.breakdown ?? []).filter((r) => r.points < 1).length;
  const points = scoreHistory(history);

  async function saveMissed() {
    setBusy(true);
    setError(null);
    try {
      setCards(await addMissedCards(attempt.id));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <HeroBand
        eyebrow={`${attempt.exam.name} mock exam`}
        title={v.title}
        body={v.line}
        emotion={v.tone === "pass" ? "excited" : "encouraging"}
        action={
          missed > 0 && !cards
            ? { title: busy ? "Saving cards…" : "Review the ones you missed", icon: "albums", onPress: () => void saveMissed(), disabled: busy }
            : undefined
        }
        testID="exam-result"
      >
        <View style={styles.scoreRow}>
          <ProgressRing value={result.percent / 100} size={92} stroke={10}>
            <Text style={styles.ringValue}>{result.percent}%</Text>
          </ProgressRing>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.bigScore}>
              {Number(attempt.score)} / {Number(attempt.max_score)}
            </Text>
            <Text style={type.micro}>points · {attempt.exam.minutes} minute exam</Text>
            {result.pass_percent !== null ? <Text style={type.micro}>Pass mark {result.pass_percent}%</Text> : null}
          </View>
        </View>
      </HeroBand>
      <ErrorMessage message={error} />

      {cards ? (
        <Card tint={palette.successSoft} style={{ gap: 8 }}>
          <Text style={styles.section}>
            {cards.added > 0
              ? `${cards.added} new card${cards.added === 1 ? "" : "s"} added to your flashcards`
              : "Those questions are already in your flashcards"}
          </Text>
          <Text style={type.micro}>
            {cards.already > 0 && cards.added > 0 ? `${cards.already} were there already. ` : ""}They come back in Review when
            FSRS says it is time.
          </Text>
          <Button title="Open Review" icon="albums" onPress={() => router.navigate("/review")} />
        </Card>
      ) : missed === 0 ? (
        <Card tint={palette.successSoft}>
          <Text style={styles.section}>Nothing missed. Every question was right.</Text>
        </Card>
      ) : null}

      <FadeUp index={1}>
        <Card style={{ gap: 12 }}>
          <Text style={styles.section}>Score by section</Text>
          {result.sections.map((s) => (
            <View key={s.id} style={{ gap: 4 }} accessible accessibilityLabel={`${s.name}: ${s.points} of ${s.max}`}>
              <View style={styles.sectionRow}>
                <Text style={styles.rowName}>{s.name}</Text>
                <Text style={styles.rowScore}>
                  {s.points} / {s.max}
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${s.percent}%` }]} />
              </View>
            </View>
          ))}
          <Text style={type.micro}>{attempt.exam.note}</Text>
        </Card>
      </FadeUp>

      {points.length ? (
        <FadeUp index={2}>
          <Card style={{ gap: 8 }}>
            <Text style={styles.section}>Your scores over time</Text>
            <ScoreLineChart points={points} />
          </Card>
        </FadeUp>
      ) : null}

      <Text style={[styles.section, { marginTop: 4 }]}>Question by question</Text>
      {attempt.questions.map((question, index) => (
        <ReviewCard key={question.id} index={index} question={question} item={items.get(question.id)} />
      ))}
    </>
  );
}

function ReviewCard({ index, question, item }: { index: number; question: Question; item?: ResultItem }) {
  const right = (item?.points ?? 0) >= 1;
  return (
    <Card style={{ gap: 8 }}>
      <View style={styles.sectionRow}>
        <Text style={type.micro}>
          {index + 1} · {question.section}
        </Text>
        <Chip label={right ? "Right" : item && item.points > 0 ? "Partly" : "Missed"} tone={right ? "turquoise" : "sun"} />
      </View>
      {question.type === "reading" && question.passage ? (
        <View style={styles.passage}>
          <Text style={styles.passageText}>{question.passage}</Text>
        </View>
      ) : null}
      <Text style={styles.prompt}>{question.prompt}</Text>
      {question.type === "free_text" ? (
        <>
          <Text style={type.body}>Your answer: {String(item?.given ?? "") || "(blank)"}</Text>
          <Text style={type.micro}>
            Model answer: {item?.reference} (similarity {item?.similarity})
          </Text>
        </>
      ) : (
        question.options.map((option, i) => {
          const correct = item?.answer === i;
          const wrong = item?.given === i && !correct;
          return (
            <View key={i} style={[styles.option, correct && styles.optionCorrect, wrong && styles.optionWrong]}>
              <Text style={styles.optionKey}>{i + 1}</Text>
              <Text style={styles.optionText}>{option}</Text>
              {correct ? <Ionicons name="checkmark" size={18} color={palette.success} /> : null}
            </View>
          );
        })
      )}
      {item?.explain ? <Text style={type.micro}>{item.explain}</Text> : null}
    </Card>
  );
}

const DOT: Record<NavState, { box: object; text: object }> = {
  current: { box: { backgroundColor: palette.rose, borderColor: palette.rose }, text: { color: "#FFFFFF" } },
  answered: { box: { backgroundColor: palette.roseSoft, borderColor: palette.blush }, text: { color: palette.roseDeep } },
  open: { box: { backgroundColor: palette.paper, borderColor: palette.line }, text: { color: palette.muted } },
};

const styles = StyleSheet.create({
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
  sectionName: { fontFamily: fonts.black, fontSize: 24, color: palette.ink },
  clock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
  clockUrgent: { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
  clockText: { fontFamily: fonts.black, fontSize: 20, color: palette.ink, fontVariant: ["tabular-nums"] },
  layout: { gap: 14 },
  layoutWide: { flexDirection: "row", alignItems: "flex-start" },
  sideColumn: { width: 300 },
  prompt: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28, color: palette.ink },
  passage: { backgroundColor: palette.turquoiseSoft, borderRadius: 14, padding: 14 },
  passageText: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 30, color: palette.ink },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: 14,
    backgroundColor: palette.paper,
    cursor: "pointer",
  },
  optionChosen: { borderColor: palette.rose, backgroundColor: palette.roseSoft },
  optionCorrect: { borderColor: palette.success, backgroundColor: palette.successSoft },
  optionWrong: { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
  optionKey: { width: 22, fontFamily: fonts.black, fontSize: 15, color: palette.muted, textAlign: "center" },
  optionText: { flex: 1, fontFamily: fonts.medium, fontSize: 17, color: palette.ink },
  input: {
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: 14,
    padding: 12,
    fontSize: 18,
    fontFamily: fonts.regular,
    color: palette.ink,
    backgroundColor: palette.paper,
  },
  nav: { flexDirection: "row", gap: 10 },
  dots: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  dot: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: "center", justifyContent: "center", cursor: "pointer" },
  dotText: { fontFamily: fonts.bold, fontSize: 14 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  ringValue: { fontFamily: fonts.black, fontSize: 20, color: palette.ink },
  bigScore: { fontFamily: fonts.black, fontSize: 30, color: palette.ink },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowName: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  rowScore: { fontFamily: fonts.bold, fontSize: 16, color: palette.roseDeep },
  track: { height: 10, borderRadius: 5, backgroundColor: palette.roseSoft, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, backgroundColor: palette.rose },
});
