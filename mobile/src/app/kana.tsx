import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { LessonThumb } from "@/components/lesson-thumb";
import { Lotl } from "@/components/lotl";
import { VoiceNotice } from "@/components/voice-notice";
import { AnimatedBar, Confetti, FadeUp, PressableScale, usePop, usePulse, useShake } from "@/components/motion";
import {
  Body,
  Button,
  Card,
  CenteredLoading,
  Chip,
  ErrorMessage,
  HeroBand,
  Screen,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  buildQuiz,
  getKana,
  getLessons,
  letterWord,
  rowLabel,
  scriptInfo,
  soundOf,
  type Kana,
  type KanaLesson,
  type QuizQuestion,
} from "@/lib/kana";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, type } from "@/theme";
import { ALPHABET } from "@/lib/languages";
import { useProfile } from "@/providers/profile-provider";

type Mode = "chart" | "quiz";


const GROUPS: { key: Kana["group"]; title: string }[] = [
  { key: "basic", title: "Basic sounds" },
  { key: "dakuten", title: "Voiced (゛ and ゜)" },
  { key: "yoon", title: "Combinations (small ゃゅょ)" },
];

/** FR-CONT-02: the alphabet(s) of the language being learnt: chart, lessons, sounds and a quiz. */
export default function KanaScreen() {
  const [all, setAll] = useState<Kana[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosenScript, setScript] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("chart");
  const [selected, setSelected] = useState<Kana | null>(null);
  const [lessons, setLessons] = useState<KanaLesson[] | null>(null);

  // Reload on every visit, so a finished lesson shows straight away.
  // Also called by "Try again": expo-router's useFocusEffect does not re-run while focused.
  const load = useCallback(() => {
    Promise.all([getKana(), getLessons()])
      .then(([k, l]) => {
        setAll(k);
        setLessons(l);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  const scripts = useMemo(() => [...new Set((all ?? []).map((k) => k.script))], [all]);
  const script = chosenScript && scripts.includes(chosenScript) ? chosenScript : (scripts[0] ?? "hiragana");
  const info = scriptInfo(script);
  const kana = useMemo(() => (all ?? []).filter((k) => k.script === script), [all, script]);
  const nextLesson = (lessons ?? []).filter((l) => l.script === script).find((l) => l.status === "available");

  if (!all) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); load(); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading the alphabet…" />
    );
  }

  return (
    <Screen>
      <HeroBand
        eyebrow="Beginners"
        title={`${info.native} ${info.label}`}
        body={info.blurb}
        emotion="happy"
        action={
          nextLesson
            ? {
                title: `Continue: ${nextLesson.title}`,
                icon: "play",
                onPress: () => router.push(`/kana-lesson/${nextLesson.id}` as Href),
              }
            : mode === "chart"
              ? { title: "Take the quiz", icon: "help-circle-outline", onPress: () => setMode("quiz") }
              : { title: "Back to the chart", icon: "grid-outline", onPress: () => setMode("chart") }
        }
        testID="kana-hero"
      />

      <FadeUp index={1} style={styles.switchRow}>
        {scripts.length > 1
          ? scripts.map((s) => (
              <Chip key={s} label={scriptInfo(s).label} glyph={scriptInfo(s).glyph} selected={script === s} onPress={() => setScript(s)} />
            ))
          : null}
        <View style={{ flex: 1 }} />
        <Chip
          label={mode === "chart" ? "Quiz" : "Chart"}
          icon={mode === "chart" ? "help-circle-outline" : "grid-outline"}
          tone="turquoise"
          onPress={() => setMode(mode === "chart" ? "quiz" : "chart")}
        />
      </FadeUp>

      <VoiceNotice />

      {lessons ? <LessonRoad lessons={lessons.filter((l) => l.script === script)} /> : null}

      {mode === "chart" ? (
        <>
          {selected ? <Detail kana={selected} /> : null}
          {GROUPS.filter((group) => kana.some((k) => k.group === group.key)).map((group, gi) => (
            <ChartGroup
              key={`${script}-${group.key}`}
              title={group.title}
              kana={kana.filter((k) => k.group === group.key)}
              index={gi}
              selected={selected}
              onSelect={(k) => {
                setSelected(k);
                void speakLearning(soundOf(k));
              }}
            />
          ))}
        </>
      ) : (
        <Quiz key={script} kana={kana} />
      )}
    </Screen>
  );
}

/** FR-CONT-03: the lessons as a path; the next one gently pulses. */
function LessonRoad({ lessons }: { lessons: KanaLesson[] }) {
  const done = lessons.filter((l) => l.status === "completed").length;
  const next = lessons.find((l) => l.status === "available");
  return (
    <FadeUp index={2}>
      <Card>
        <View style={styles.groupHead}>
          <Text style={type.h3}>Lessons</Text>
          <Text style={type.micro}>
            {done}/{lessons.length} done
          </Text>
        </View>
        <AnimatedBar value={lessons.length ? done / lessons.length : 0} height={6} />
        <View style={{ gap: 8 }}>
          {lessons.map((lesson, i) => (
            <LessonStop key={lesson.id} lesson={lesson} number={i + 1} next={lesson.id === next?.id} />
          ))}
        </View>
      </Card>
    </FadeUp>
  );
}

function LessonStop({ lesson, number, next }: { lesson: KanaLesson; number: number; next: boolean }) {
  const locked = lesson.status === "locked";
  const completed = lesson.status === "completed";
  const pulse = usePulse(next);
  return (
    <Animated.View style={next ? pulse : undefined}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Lesson ${number}: ${lesson.title}, ${lesson.status}`}
        disabled={locked}
        onPress={() => router.push(`/kana-lesson/${lesson.id}` as Href)}
        style={[styles.stop, next && styles.stopNext, completed && styles.stopDone, locked && styles.stopLocked]}
      >
        <View style={[styles.stopBadge, completed && styles.stopBadgeDone, next && styles.stopBadgeNext]}>
          {completed ? (
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          ) : locked ? (
            <Ionicons name="lock-closed" size={14} color={palette.muted} />
          ) : (
            <Text style={styles.stopNumber}>{number}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.bodyStrong, locked && { color: palette.muted }]}>{lesson.title}</Text>
          <LessonThumb kana={lesson.kana} learnt={lesson.learnt} status={lesson.status} />
        </View>
        {!locked ? <Ionicons name="chevron-forward" size={18} color={palette.muted} /> : null}
      </PressableScale>
    </Animated.View>
  );
}

function Detail({ kana }: { kana: Kana }) {
  const pop = usePop(kana.id);
  return (
    <Animated.View style={pop}>
      <Card stamp style={styles.detail}>
        {/* Combination kana (きゃ) are two characters wide, so they get a smaller size. */}
        <Text style={[styles.detailChar, kana.char.length > 1 && styles.detailCharPair]}>{kana.char}</Text>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.detailRomaji}>{kana.romaji}</Text>
          {kana.example ? (
            <Text style={type.body}>
              {kana.example.word} · {kana.example.meaning}
            </Text>
          ) : (
            <Text style={type.body}>{rowLabel(kana)}</Text>
          )}
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Hear ${kana.romaji}`}
          onPress={() => void speakLearning(kana.example?.word ?? soundOf(kana))}
          style={styles.speak}
        >
          <Ionicons name="volume-high" size={22} color="#FFFFFF" />
        </PressableScale>
      </Card>
    </Animated.View>
  );
}

function ChartGroup({
  title,
  kana,
  index,
  selected,
  onSelect,
}: {
  title: string;
  kana: Kana[];
  index: number;
  selected: Kana | null;
  onSelect: (k: Kana) => void;
}) {
  const rows = useMemo(() => {
    const map = new Map<string, Kana[]>();
    for (const k of kana) map.set(k.row, [...(map.get(k.row) ?? []), k]);
    return [...map.values()];
  }, [kana]);
  const learnt = kana.filter((k) => k.state === 2).length;
  return (
    <FadeUp index={index + 2}>
      <Card>
        <View style={styles.groupHead}>
          <Text style={type.h3}>{title}</Text>
          <Text style={type.micro}>
            {learnt}/{kana.length} learnt
          </Text>
        </View>
        <AnimatedBar value={kana.length ? learnt / kana.length : 0} height={6} color={palette.turquoise} track={palette.turquoiseSoft} />
        {rows.map((row, ri) => (
          <View key={row[0].row} style={styles.row} accessibilityLabel={rowLabel(row[0])}>
            {row.map((k, ci) => (
              <FadeUp key={k.id} index={ri + ci} style={styles.cellWrap}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`${k.char}, ${k.romaji}`}
                  onPress={() => onSelect(k)}
                  style={[
                    styles.cell,
                    k.state === 2 && styles.cellLearnt,
                    k.state !== null && k.state !== 2 && styles.cellStarted,
                    selected?.id === k.id && styles.cellSelected,
                  ]}
                >
                  <Text style={styles.cellChar}>{k.char}</Text>
                  <Text style={styles.cellRomaji}>{k.romaji}</Text>
                </PressableScale>
              </FadeUp>
            ))}
          </View>
        ))}
      </Card>
    </FadeUp>
  );
}

function Quiz({ kana }: { kana: Kana[] }) {
  const course = useProfile().profile?.target_language ?? "ja";
  // Only the groups this alphabet has (Hangul and Pinyin have no voiced or combined sets).
  const groups = GROUPS.map((g) => g.key).filter((g) => kana.some((k) => k.group === g));
  const [chosen, setChosen] = useState<Kana["group"][]>(["basic"]);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [step, setStep] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const shake = useShake();

  const pool = kana.filter((k) => chosen.includes(k.group));

  if (!questions) {
    return (
      <FadeUp style={{ gap: 14 }}>
        <Card style={{ alignItems: "center" }}>
          <Lotl emotion="thinking" size="md" decorative />
          <Text style={type.h2}>Quick quiz</Text>
          <Body>10 questions: read the letter, or find the letter for a sound.</Body>
          <View style={styles.switchRow}>
            {groups.map((g) => (
              <Chip
                key={g}
                label={GROUPS.find((x) => x.key === g)!.title.split(" (")[0]}
                selected={chosen.includes(g)}
                onPress={() =>
                  setChosen(chosen.includes(g) ? chosen.filter((x) => x !== g) : [...chosen, g])
                }
              />
            ))}
          </View>
        </Card>
        <Button
          title="Start quiz"
          disabled={pool.length < 4}
          onPress={() => {
            setQuestions(buildQuiz(pool, 10));
            setStep(0);
            setScore(0);
            setPicked(null);
          }}
        />
      </FadeUp>
    );
  }

  const question = questions[step];
  if (!question) {
    const perfect = score === questions.length;
    return (
      <View>
        <FadeUp style={{ alignItems: "center", gap: 10 }}>
          <Lotl emotion={score >= questions.length * 0.7 ? "excited" : "encouraging"} size="lg" decorative />
          <Text style={type.h1}>
            {score} / {questions.length}
          </Text>
          <Body>{perfect ? `Perfect! ${ALPHABET[course].wow}` : "Nice work. Try again to beat your score."}</Body>
          <View style={{ alignSelf: "stretch", gap: 10 }}>
            <Button title="Play again" onPress={() => setQuestions(null)} />
          </View>
        </FadeUp>
        {score >= questions.length * 0.7 ? <Confetti /> : null}
      </View>
    );
  }

  function choose(option: string) {
    if (picked) return;
    setPicked(option);
    if (option === question.answer) setScore((s) => s + 1);
    else shake.shake();
    void speakLearning(soundOf(question.kana));
  }

  return (
    <FadeUp key={step} style={{ gap: 14 }}>
      <AnimatedBar value={step / questions.length} height={8} />
      <Animated.View style={shake.style}>
        <Card stamp style={styles.prompt}>
          <Text style={type.micro}>
            {question.direction === "kana" ? "How do you read this?" : `Which ${letterWord(question.kana.script)} is this sound?`}
          </Text>
          <Text style={question.direction === "kana" ? styles.promptKana : styles.promptRomaji}>
            {question.prompt}
          </Text>
        </Card>
      </Animated.View>
      <View style={styles.options}>
        {question.options.map((option) => {
          const isAnswer = option === question.answer;
          const state = !picked ? "idle" : isAnswer ? "right" : option === picked ? "wrong" : "idle";
          return (
            <View key={option} style={styles.optionWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={option}
                onPress={() => choose(option)}
                style={[
                  styles.option,
                  state === "right" && styles.optionRight,
                  state === "wrong" && styles.optionWrong,
                ]}
              >
                <Text style={question.direction === "kana" ? styles.optionRomaji : styles.optionKana}>
                  {option}
                </Text>
              </PressableScale>
            </View>
          );
        })}
      </View>
      {picked ? (
        <Button
          title={step + 1 === questions.length ? "See score" : "Next"}
          onPress={() => {
            setPicked(null);
            setStep(step + 1);
          }}
        />
      ) : null}
    </FadeUp>
  );
}

const styles = StyleSheet.create({
  stop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: palette.line,
    backgroundColor: palette.paper,
  },
  stopNext: { borderColor: palette.rose, backgroundColor: palette.roseSoft },
  stopDone: { borderColor: palette.turquoise, backgroundColor: palette.turquoiseSoft },
  stopLocked: { opacity: 0.6 },
  stopBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.line,
  },
  stopBadgeNext: { backgroundColor: palette.rose },
  stopBadgeDone: { backgroundColor: palette.turquoiseDeep },
  stopNumber: { fontFamily: fonts.black, color: "#FFFFFF", fontSize: 14 },
  switchRow: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 12 },
  detail: { flexDirection: "row", alignItems: "center", gap: 12 },
  detailChar: { fontSize: 56, fontWeight: "700", color: palette.ink, minWidth: 70, textAlign: "center" },
  detailCharPair: { fontSize: 40 },
  detailRomaji: { fontFamily: fonts.black, fontSize: 24, color: palette.roseDeep },
  speak: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: palette.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  groupHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  row: { flexDirection: "row", gap: 6 },
  cellWrap: { flex: 1, maxWidth: 76 },
  cell: {
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: "center",
    paddingVertical: 8,
  },
  cellStarted: { borderColor: palette.blush, backgroundColor: palette.roseSoft },
  cellLearnt: { borderColor: palette.turquoise, backgroundColor: palette.turquoiseSoft },
  cellSelected: { borderColor: palette.rose, borderWidth: 2.5 },
  cellChar: { fontSize: 24, fontWeight: "700", color: palette.ink },
  cellRomaji: { fontFamily: fonts.semibold, fontSize: 11, color: palette.muted },
  prompt: { alignItems: "center", paddingVertical: 24 },
  promptKana: { fontSize: 72, fontWeight: "700", color: palette.ink },
  promptRomaji: { fontFamily: fonts.black, fontSize: 48, color: palette.roseDeep },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  optionWrap: { width: "47%", flexGrow: 1 },
  option: {
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: "center",
    paddingVertical: 18,
  },
  optionRight: { borderColor: palette.success, backgroundColor: palette.successSoft },
  optionWrong: { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
  optionKana: { fontSize: 34, fontWeight: "700", color: palette.ink },
  optionRomaji: { fontFamily: fonts.bold, fontSize: 22, color: palette.ink },
});
