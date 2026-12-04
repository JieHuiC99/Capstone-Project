import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { Confetti, FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  answeredCount,
  clock,
  getPaper,
  markPaper,
  noteToCard,
  savePaper,
  type Answer,
  type PaperAttempt,
} from "@/lib/exam";
import { fonts, palette, radius, type } from "@/theme";

const OPTIONS = [1, 2, 3, 4] as const;

/**
 * FR-CERT-03: the answer sheet for an official past paper the learner has in front of them.
 * One section at a time with the official time limit (pause allowed; time is saved), then the
 * learner types the answer key, and Lotl marks the paper with the official pass rules.
 */
export default function PaperScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [paper, setPaper] = useState<PaperAttempt | null>(null);
  const [section, setSection] = useState(0);
  const [running, setRunning] = useState(false);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const elapsed = useRef<Record<string, number>>({});

  useEffect(() => {
    getPaper(Number(id))
      .then((p) => {
        setPaper(p);
        elapsed.current = { ...p.seconds };
      })
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  // The timer counts the current section's time; it's saved when paused or switching sections.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running || !paper) return;
    const sid = paper.sections[section].id;
    const timer = setInterval(() => {
      elapsed.current[sid] = (elapsed.current[sid] ?? 0) + 1;
      tick((n) => n + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [running, paper, section]);

  const persist = useCallback(
    (answers?: PaperAttempt["answers"]) => {
      if (!paper || paper.marked_at) return;
      void savePaper(paper.id, { answers, seconds: elapsed.current }).catch(() => undefined);
    },
    [paper],
  );

  if (!paper) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} />
      </Screen>
    ) : (
      <CenteredLoading label="Opening your answer sheet…" />
    );
  }

  const current = paper.sections[section];
  const left = current.minutes * 60 - (elapsed.current[current.id] ?? 0);

  function choose(question: number, option: Answer) {
    if (!paper) return;
    const answers = { ...paper.answers, [current.id]: [...(paper.answers[current.id] ?? [])] };
    answers[current.id][question] = answers[current.id][question] === option ? null : option;
    setPaper({ ...paper, answers });
    persist(answers);
  }

  function goTo(index: number) {
    setRunning(false);
    persist();
    setSection(index);
  }

  async function mark() {
    if (!paper) return;
    setBusy(true);
    setError(null);
    try {
      await savePaper(paper.id, { answers: paper.answers, seconds: elapsed.current });
      setPaper(await markPaper(paper.id, keys));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (paper.result) return <Results paper={paper} />;

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>{paper.exam_name}</Eyebrow>
        <Text style={type.h1}>{paper.label}</Text>
        <Body>Answer on this sheet while you read or listen to your copy of the paper.</Body>
      </FadeUp>

      <View style={styles.chips}>
        {paper.sections.map((s, i) => (
          <Chip
            key={s.id}
            label={`${s.name.split(" (")[0]} · ${answeredCount(paper.answers[s.id])}/${s.questions}`}
            selected={i === section}
            onPress={() => goTo(i)}
          />
        ))}
      </View>

      <Card style={styles.timerCard}>
        <View style={styles.timerText}>
          <Text style={styles.sectionName}>{current.name}</Text>
          <Text style={type.micro}>Official time: {current.minutes} minutes</Text>
        </View>
        <Text style={[styles.clock, left < 0 && { color: palette.danger }]} accessibilityLabel={`Time left ${clock(left)}`}>
          {clock(left)}
        </Text>
        <Button
          title={running ? "Pause" : (elapsed.current[current.id] ?? 0) > 0 ? "Resume" : "Start"}
          variant={running ? "secondary" : "primary"}
          onPress={() => {
            if (running) persist();
            setRunning(!running);
          }}
        />
      </Card>

      <Card style={{ gap: 6 }}>
        {Array.from({ length: current.questions }, (_, q) => (
          <View key={q} style={styles.qRow}>
            <Text style={styles.qNumber}>{q + 1}</Text>
            {OPTIONS.map((option) => {
              const picked = paper.answers[current.id]?.[q] === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: picked }}
                  accessibilityLabel={`Question ${q + 1}, option ${option}`}
                  onPress={() => choose(q, option)}
                  style={[styles.bubble, picked && styles.bubblePicked]}
                >
                  <Text style={[styles.bubbleText, picked && styles.bubbleTextPicked]}>{option}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={styles.sectionName}>Finished? Enter the answer key</Text>
        <Body>Copy the official answers from the paper&apos;s answer key, e.g. &quot;3 1 4 2 …&quot;.</Body>
        {paper.sections.map((s) => (
          <View key={s.id} style={{ gap: 4 }}>
            <Text style={type.micro}>
              {s.name} ({s.questions} answers)
            </Text>
            <TextInput
              style={styles.keyInput}
              value={keys[s.id] ?? ""}
              onChangeText={(v) => setKeys((k) => ({ ...k, [s.id]: v }))}
              keyboardType="number-pad"
              placeholder="1 3 2 4 …"
              placeholderTextColor={palette.muted}
              accessibilityLabel={`Answer key for ${s.name}`}
            />
          </View>
        ))}
        <ErrorMessage message={error} />
        <Button title="Mark my paper" onPress={mark} loading={busy} />
      </Card>
    </Screen>
  );
}

function Results({ paper }: { paper: PaperAttempt }) {
  const r = paper.result!;
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const sectionName = (sid: string) => paper.sections.find((s) => s.id === sid)?.name.split(" (")[0] ?? sid;

  async function saveNote(sid: string, question: number) {
    const key = `${sid}-${question}`;
    try {
      await noteToCard(paper.id, sid, question, notes[key] ?? "");
      setSaved((s) => ({ ...s, [key]: true }));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <FadeUp style={{ alignItems: "center", gap: 8 }}>
          <Lotl emotion={r.passed ? "excited" : "encouraging"} size="md" decorative />
          <Eyebrow>{paper.exam_name}</Eyebrow>
          <Text style={styles.total}>
            {r.total} / {r.total_max}
          </Text>
          <Text style={styles.verdict}>
            {r.grade !== undefined
              ? r.grade
                ? `${r.grade} reached`
                : "Below Level 1"
              : r.passed === undefined
                ? `${r.percent}%`
                : r.passed
                  ? "Pass"
                  : "Not a pass yet"}
          </Text>
          {r.pass_mark ? <Text style={type.micro}>Pass mark {r.pass_mark}, and every section minimum.</Text> : null}
        </FadeUp>

        <Card style={{ gap: 8 }}>
          {r.groups.map((g) => (
            <View key={g.name} style={styles.groupRow}>
              <Text style={styles.groupName}>{g.name}</Text>
              <Text style={[styles.groupScore, !g.meets_min && { color: palette.danger }]}>
                {g.score}/{g.max}
                {g.min ? ` (min ${g.min})` : ""}
              </Text>
              <Text style={type.micro}>
                {g.correct}/{g.questions} right
              </Text>
            </View>
          ))}
          <Text style={type.micro}>{paper.note}</Text>
        </Card>

        {r.wrong.length ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.sectionName}>Questions to look at again ({r.wrong.length})</Text>
            <Body>Write why you got it wrong; it becomes a review card, so the lesson comes back before the exam.</Body>
            {r.wrong.slice(0, 40).map((w) => {
              const key = `${w.section}-${w.question}`;
              return (
                <View key={key} style={{ gap: 4 }}>
                  <Text style={styles.wrongTitle}>
                    {sectionName(w.section)} Q{w.question}: you chose {w.chosen ?? "nothing"}, answer {w.answer}
                  </Text>
                  {saved[key] ? (
                    <Text style={styles.saved}>Added to your reviews</Text>
                  ) : (
                    <View style={styles.noteRow}>
                      <TextInput
                        style={[styles.keyInput, { flex: 1 }]}
                        value={notes[key] ?? ""}
                        onChangeText={(v) => setNotes((n) => ({ ...n, [key]: v }))}
                        placeholder="What I should remember"
                        placeholderTextColor={palette.muted}
                        accessibilityLabel={`Note for ${sectionName(w.section)} question ${w.question}`}
                      />
                      <Button title="Save" variant="secondary" disabled={!notes[key]?.trim()} onPress={() => void saveNote(w.section, w.question)} />
                    </View>
                  )}
                </View>
              );
            })}
            <ErrorMessage message={error} />
          </Card>
        ) : null}
      </Screen>
      {r.passed ? <Confetti /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  timerCard: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  timerText: { flex: 1, minWidth: 130 },
  sectionName: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  clock: { fontFamily: fonts.black, fontSize: 24, color: palette.roseDeep, fontVariant: ["tabular-nums"] },
  qRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  qNumber: { width: 28, fontFamily: fonts.bold, color: palette.muted, textAlign: "right" },
  bubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
  },
  bubblePicked: { backgroundColor: palette.rose, borderColor: palette.rose },
  bubbleText: { fontFamily: fonts.bold, color: palette.ink },
  bubbleTextPicked: { color: "#FFFFFF" },
  keyInput: {
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: radius.field,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: palette.ink,
    backgroundColor: palette.paper,
  },
  total: { fontFamily: fonts.black, fontSize: 40, color: palette.ink },
  verdict: { fontFamily: fonts.bold, fontSize: 18, color: palette.roseDeep },
  groupRow: { gap: 2 },
  groupName: { fontFamily: fonts.semibold, color: palette.ink },
  groupScore: { fontFamily: fonts.bold, fontSize: 18, color: palette.ink },
  wrongTitle: { fontFamily: fonts.semibold, color: palette.ink },
  noteRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  saved: { fontFamily: fonts.semibold, color: palette.success },
});
