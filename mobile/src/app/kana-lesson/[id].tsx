import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Lotl } from "@/components/lotl";
import {
  AnimatedBar,
  Confetti,
  FadeUp,
  PressableScale,
  usePop,
  useShake,
} from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { VoiceNotice } from "@/components/voice-notice";
import { errorMessage } from "@/lib/api";
import {
  buildQuiz,
  completeLesson,
  getKana,
  getLessons,
  scriptInfo,
  soundOf,
  type Kana,
  type KanaLesson,
  type QuizQuestion,
} from "@/lib/kana";
import {
  isMarksLesson,
  isPair,
  listenQuestions,
  matchRounds,
  nextStep,
  shuffle,
  type LessonStep,
} from "@/lib/lesson";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, type } from "@/theme";
import { ALPHABET } from "@/lib/languages";
import { praise } from "@/lib/partner-text";
import { useProfile } from "@/providers/profile-provider";

const STEP_LABEL: Record<LessonStep, string> = {
  meet: "Meet the letters",
  match: "Match the sounds",
  listen: "Listen and pick",
  check: "Quick check",
  done: "Lesson complete",
};

/** FR-CONT-03: one guided kana lesson. */
export default function KanaLessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [lessons, setLessons] = useState<KanaLesson[] | null>(null);
  const [all, setAll] = useState<Kana[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const [step, setStep] = useState<LessonStep>("meet");
  const [score, setScore] = useState({ right: 0, total: 0 });

  useEffect(() => {
    Promise.all([getLessons(), getKana()])
      .then(([l, k]) => {
        setLessons(l);
        setAll(k);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [retry]);

  const lesson = lessons?.find((l) => l.id === id);
  const kana = useMemo(() => {
    if (!lesson || !all) return [];
    return lesson.kana
      .map((c) => all.find((k) => k.char === c && k.script === lesson.script))
      .filter((k): k is Kana => Boolean(k));
  }, [lesson, all]);
  const earlier = useMemo(
    () => (all ?? []).filter((k) => lesson && k.script === lesson.script && k.state !== null && k.group !== "extra"),
    [all, lesson],
  );

  if (error) {
    return (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    );
  }
  if (!lessons || !all) return <CenteredLoading label="Opening the lesson…" />;
  if (!lesson) {
    return (
      <Screen>
        <Body>This lesson does not exist.</Body>
      </Screen>
    );
  }

  const steps: LessonStep[] = isMarksLesson(kana) ? ["meet", "done"] : ["meet", "match", "listen", "check", "done"];
  const advance = () => setStep(nextStep(step, kana));
  const record = (right: boolean) => setScore((s) => ({ right: s.right + Number(right), total: s.total + 1 }));

  return (
    <Screen>
      <FadeUp style={{ gap: 6 }}>
        <Eyebrow color={palette.turquoiseDeep}>
          {scriptInfo(lesson.script).label} · lesson {lessons.filter((l) => l.script === lesson.script).indexOf(lesson) + 1}
        </Eyebrow>
        <Text style={type.h1}>{lesson.title}</Text>
        <Text style={type.micro}>{STEP_LABEL[step]}</Text>
        <AnimatedBar value={steps.indexOf(step) / (steps.length - 1)} height={8} color={palette.turquoise} track={palette.turquoiseSoft} />
      </FadeUp>
      <VoiceNotice />

      {step === "meet" ? <Meet kana={kana} onDone={advance} /> : null}
      {step === "match" ? <Match kana={kana} onDone={advance} /> : null}
      {step === "listen" ? <Listen kana={kana} pool={[...kana, ...earlier]} onAnswer={record} onDone={advance} /> : null}
      {step === "check" ? <Check kana={kana} earlier={earlier} onAnswer={record} onDone={advance} /> : null}
      {step === "done" ? <Done lesson={lesson} lessons={lessons} score={score} /> : null}
    </Screen>
  );
}

function Meet({ kana, onDone }: { kana: Kana[]; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const current = kana[index];
  const pop = usePop(index);

  useEffect(() => {
    if (current) void speakLearning(soundOf(current));
  }, [current]);

  if (!current) return null;
  const last = index === kana.length - 1;
  return (
    <View style={{ gap: 14 }}>
      <Animated.View style={pop}>
        <Card stamp style={styles.meet}>
          <Text style={type.micro}>
            {index + 1} of {kana.length}
          </Text>
          <Text style={styles.glyph}>{current.char}</Text>
          <Text style={styles.romaji}>{current.romaji}</Text>
          {current.hint ? <Text style={[type.body, styles.center]}>{current.hint}</Text> : null}
          <View style={styles.row}>
            <SoundButton label="Hear it" onPress={() => void speakLearning(soundOf(current))} />
            {current.example ? (
              <SoundButton
                label={`${current.example.word} · ${current.example.meaning}`}
                onPress={() => void speakLearning(current.example!.word)}
              />
            ) : null}
          </View>
        </Card>
      </Animated.View>
      <View style={styles.row}>
        {index > 0 ? (
          <View style={{ flex: 1 }}>
            <Button title="Back" variant="secondary" onPress={() => setIndex(index - 1)} />
          </View>
        ) : null}
        <View style={{ flex: 1.4 }}>
          <Button title={last ? "Got them" : "Next"} onPress={() => (last ? onDone() : setIndex(index + 1))} />
        </View>
      </View>
    </View>
  );
}

function SoundButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.sound}>
      <Ionicons name="volume-high" size={16} color={palette.roseDeep} />
      <Text style={styles.soundText}>{label}</Text>
    </PressableScale>
  );
}

function Match({ kana, onDone }: { kana: Kana[]; onDone: () => void }) {
  const rounds = useMemo(() => matchRounds(shuffle(kana)), [kana]);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<Kana | null>(null);
  const [matched, setMatched] = useState<number[]>([]);
  const shake = useShake();
  const pairs = rounds[round] ?? [];
  const sounds = useMemo(() => shuffle(pairs.map((k) => k.romaji)), [pairs]);

  function chooseSound(romaji: string) {
    if (!picked) return;
    if (isPair(picked, romaji)) {
      const next = [...matched, picked.id];
      setMatched(next);
      void speakLearning(soundOf(picked));
      setPicked(null);
      if (pairs.every((k) => next.includes(k.id))) {
        setTimeout(() => {
          if (round + 1 < rounds.length) {
            setRound(round + 1);
            setMatched([]);
          } else onDone();
        }, 450);
      }
    } else {
      shake.shake();
      setPicked(null);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Body>Tap a letter, then its sound.</Body>
      <Animated.View style={[styles.matchGrid, shake.style]}>
        <View style={styles.column}>
          {pairs.map((k) => {
            const done = matched.includes(k.id);
            return (
              <PressableScale
                key={k.id}
                accessibilityRole="button"
                accessibilityLabel={k.char}
                disabled={done}
                onPress={() => setPicked(k)}
                style={[styles.tile, picked?.id === k.id && styles.tilePicked, done && styles.tileDone]}
              >
                <Text style={styles.tileKana}>{k.char}</Text>
              </PressableScale>
            );
          })}
        </View>
        <View style={styles.column}>
          {sounds.map((romaji) => {
            const done = pairs.some((k) => k.romaji === romaji && matched.includes(k.id));
            return (
              <PressableScale
                key={romaji}
                accessibilityRole="button"
                accessibilityLabel={romaji}
                disabled={done}
                onPress={() => chooseSound(romaji)}
                style={[styles.tile, done && styles.tileDone]}
              >
                <Text style={styles.tileRomaji}>{romaji}</Text>
              </PressableScale>
            );
          })}
        </View>
      </Animated.View>
      {rounds.length > 1 ? (
        <Text style={type.micro}>
          Round {round + 1} of {rounds.length}
        </Text>
      ) : null}
    </View>
  );
}

function Listen({
  kana,
  pool,
  onAnswer,
  onDone,
}: {
  kana: Kana[];
  pool: Kana[];
  onAnswer: (right: boolean) => void;
  onDone: () => void;
}) {
  const questions = useMemo(() => listenQuestions(kana, pool, 5), [kana, pool]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const shake = useShake();
  const q = questions[index];

  useEffect(() => {
    if (q) void speakLearning(soundOf(q.kana));
  }, [q]);

  if (!q) return null;
  function choose(option: Kana) {
    if (picked !== null) return;
    setPicked(option.id);
    const right = option.id === q.kana.id;
    onAnswer(right);
    if (!right) shake.shake();
  }
  return (
    <View style={{ gap: 14 }}>
      <Card style={styles.center}>
        <Text style={type.micro}>
          {index + 1} of {questions.length} · which one do you hear?
        </Text>
        <PressableScale accessibilityRole="button" accessibilityLabel="Play again" onPress={() => void speakLearning(soundOf(q.kana))} style={styles.bigPlay}>
          <Ionicons name="volume-high" size={34} color="#FFFFFF" />
        </PressableScale>
      </Card>
      <Animated.View style={[styles.options, shake.style]}>
        {q.options.map((o) => {
          const state = picked === null ? "idle" : o.id === q.kana.id ? "right" : o.id === picked ? "wrong" : "idle";
          return (
            <View key={o.id} style={styles.optionWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={o.char}
                onPress={() => choose(o)}
                style={[styles.tile, state === "right" && styles.tileDone, state === "wrong" && styles.tileWrong]}
              >
                <Text style={styles.tileKana}>{o.char}</Text>
              </PressableScale>
            </View>
          );
        })}
      </Animated.View>
      {picked !== null ? (
        <Button
          title={index + 1 === questions.length ? "Continue" : "Next"}
          onPress={() => {
            setPicked(null);
            if (index + 1 === questions.length) onDone();
            else setIndex(index + 1);
          }}
        />
      ) : null}
    </View>
  );
}

function Check({
  kana,
  earlier,
  onAnswer,
  onDone,
}: {
  kana: Kana[];
  earlier: Kana[];
  onAnswer: (right: boolean) => void;
  onDone: () => void;
}) {
  const questions = useMemo<QuizQuestion[]>(() => {
    const fromLesson = buildQuiz(kana, 4);
    const review = earlier.filter((k) => !kana.includes(k));
    const fromEarlier = review.length >= 4 ? buildQuiz(review, 2) : [];
    return shuffle([...fromLesson, ...fromEarlier]);
  }, [kana, earlier]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const shake = useShake();
  const q = questions[index];
  if (!q) return null;

  function choose(option: string) {
    if (picked) return;
    setPicked(option);
    const right = option === q.answer;
    onAnswer(right);
    if (!right) shake.shake();
    void speakLearning(soundOf(q.kana));
  }

  return (
    <View style={{ gap: 14 }}>
      <Animated.View style={shake.style}>
        <Card stamp style={styles.center}>
          <Text style={type.micro}>
            {index + 1} of {questions.length} · {q.direction === "kana" ? "how is this read?" : "which one is this?"}
          </Text>
          <Text style={q.direction === "kana" ? styles.glyph : styles.romajiBig}>{q.prompt}</Text>
        </Card>
      </Animated.View>
      <View style={styles.options}>
        {q.options.map((o) => {
          const state = !picked ? "idle" : o === q.answer ? "right" : o === picked ? "wrong" : "idle";
          return (
            <View key={o} style={styles.optionWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={o}
                onPress={() => choose(o)}
                style={[styles.tile, state === "right" && styles.tileDone, state === "wrong" && styles.tileWrong]}
              >
                <Text style={q.direction === "kana" ? styles.tileRomaji : styles.tileKana}>{o}</Text>
              </PressableScale>
            </View>
          );
        })}
      </View>
      {picked ? (
        <Button
          title={index + 1 === questions.length ? "Finish lesson" : "Next"}
          onPress={() => {
            setPicked(null);
            if (index + 1 === questions.length) onDone();
            else setIndex(index + 1);
          }}
        />
      ) : null}
    </View>
  );
}

function Done({
  lesson,
  lessons,
  score,
}: {
  lesson: KanaLesson;
  lessons: KanaLesson[];
  score: { right: number; total: number };
}) {
  const [added, setAdded] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    completeLesson(lesson.id)
      .then((r) => setAdded(r.added))
      .catch((e) => setError(errorMessage(e)));
  }, [lesson.id]);

  const sameScript = lessons.filter((l) => l.script === lesson.script);
  const next = sameScript[sameScript.indexOf(lesson) + 1];

  const course = useProfile().profile?.target_language ?? "ja";
  return (
    <View>
      <FadeUp style={{ alignItems: "center", gap: 10 }}>
        <Lotl emotion="excited" size="lg" decorative />
        <Text style={type.h1}>{praise(course)}</Text>
        {score.total ? (
          <Body>
            {score.right} of {score.total} right in the practice.
          </Body>
        ) : null}
        <ErrorMessage message={error} />
        {added === null && !error ? <Body>Saving your progress…</Body> : null}
        {added ? (
          <Body>
            {added.length
              ? `Added ${added.join(" ")} to your flashcards. They come up in Review, spaced so they stick.`
              : `These ${ALPHABET[course].name} are already in your flashcards.`}
          </Body>
        ) : null}
      </FadeUp>
      <View style={{ gap: 10, marginTop: 16 }}>
        {next ? (
          <Button title={`Next: ${next.title}`} onPress={() => router.replace(`/kana-lesson/${next.id}` as Href)} />
        ) : null}
        <Button title={`Back to ${ALPHABET[course].title}`} variant="secondary" onPress={() => router.replace("/kana" as Href)} />
      </View>
      <Confetti />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", textAlign: "center" },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "center" },
  meet: { alignItems: "center", gap: 10, paddingVertical: 26 },
  glyph: { fontSize: 96, lineHeight: 112, fontWeight: "700", color: palette.ink },
  romaji: { fontFamily: fonts.black, fontSize: 28, color: palette.roseDeep },
  romajiBig: { fontFamily: fonts.black, fontSize: 52, color: palette.roseDeep },
  sound: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: palette.roseSoft,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  soundText: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep, flexShrink: 1 },
  matchGrid: { flexDirection: "row", gap: 12 },
  column: { flex: 1, gap: 10 },
  tile: {
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 64,
  },
  tilePicked: { borderColor: palette.rose, backgroundColor: palette.roseSoft, borderWidth: 2.5 },
  tileDone: { borderColor: palette.success, backgroundColor: palette.successSoft },
  tileWrong: { borderColor: palette.danger, backgroundColor: palette.dangerSoft },
  tileKana: { fontSize: 34, fontWeight: "700", color: palette.ink },
  tileRomaji: { fontFamily: fonts.bold, fontSize: 22, color: palette.ink },
  bigPlay: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: palette.rose,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  optionWrap: { width: "47%", flexGrow: 1 },
});
