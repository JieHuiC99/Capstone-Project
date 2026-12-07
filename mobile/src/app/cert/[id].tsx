import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, CenteredLoading, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { fonts, palette } from "@/theme";
import { errorMessage } from "@/lib/api";
import { Lotl } from "@/components/lotl";
import { getTest, submitTest, type CertAttempt, type Question, type ResultItem } from "@/lib/cert";
import { ANSWER_PLACEHOLDER } from "@/lib/languages";
import { useProfile } from "@/providers/profile-provider";

const TYPE_LABEL: Record<Question["type"], string> = {
  vocab_reading: "Reading",
  vocab_meaning: "Meaning",
  grammar: "Grammar",
  free_text: "Translation",
};

/** Take a mock test, then see the per-question breakdown (FR-CERT-01, FR-CERT-02). */
export default function CertTestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [attempt, setAttempt] = useState<CertAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getTest(Number(id))
      .then(setAttempt)
      .catch((e) => setError(errorMessage(e)));
  }, [id, retry]);

  if (!attempt) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading />
    );
  }

  const results = new Map((attempt.breakdown ?? []).map((r) => [r.id, r]));
  const submitted = Boolean(attempt.submitted_at);
  const answered = attempt.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== "").length;

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      setAttempt(await submitTest(attempt!.id, answers));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <Title>{submitted ? "Results" : `${attempt.level} mock test`}</Title>
      {submitted ? (
        <Lotl
          emotion={Number(attempt.score) >= 0.6 * Number(attempt.max_score) ? "excited" : "encouraging"}
          size="md"
          decorative
        />
      ) : null}
      {submitted ? (
        <Text style={styles.score}>
          {Number(attempt.score)} / {Number(attempt.max_score)}
        </Text>
      ) : (
        <Body>
          {answered} of {attempt.questions.length} answered.
        </Body>
      )}

      {attempt.questions.map((question, index) => (
        <QuestionCard
          key={question.id}
          index={index}
          question={question}
          value={answers[question.id]}
          onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
          result={results.get(question.id)}
        />
      ))}

      <ErrorMessage message={error} />
      {!submitted ? (
        <Button title="Submit answers" onPress={submit} loading={submitting} />
      ) : null}
    </Screen>
  );
}

function QuestionCard({
  index,
  question,
  value,
  onChange,
  result,
}: {
  index: number;
  question: Question;
  value: number | string | undefined;
  onChange: (value: number | string) => void;
  result?: ResultItem;
}) {
  const locked = Boolean(result);
  const language = useProfile().profile?.target_language ?? "ja";
  return (
    <View style={styles.card}>
      <Text style={styles.label}>
        {index + 1}. {TYPE_LABEL[question.type]}
        {result ? `  ·  ${result.points} pt` : ""}
      </Text>
      <Text style={styles.prompt}>{question.prompt}</Text>

      {question.type === "free_text" ? (
        <>
          <TextInput
            style={styles.input}
            value={locked ? String(result?.given ?? "") : String(value ?? "")}
            onChangeText={onChange}
            editable={!locked}
            placeholder={ANSWER_PLACEHOLDER[language]}
            placeholderTextColor={colors.muted}
            maxLength={120}
          />
          {result ? (
            <Text style={styles.explain}>
              Model answer: {result.reference} (similarity {result.similarity})
            </Text>
          ) : null}
        </>
      ) : (
        <View style={styles.options}>
          {question.options.map((option, i) => {
            const chosen = (locked ? result?.given : value) === i;
            const correct = locked && result?.answer === i;
            const wrong = locked && chosen && !correct;
            return (
              <Pressable
                key={i}
                accessibilityRole="radio"
                accessibilityState={{ selected: chosen, disabled: locked }}
                disabled={locked}
                onPress={() => onChange(i)}
                style={[
                  styles.option,
                  chosen && styles.optionChosen,
                  correct && styles.optionCorrect,
                  wrong && styles.optionWrong,
                ]}
              >
                <Text style={styles.optionText}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {result?.explain ? <Text style={styles.explain}>{result.explain}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  score: { fontSize: 32, fontFamily: fonts.bold, color: colors.text },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  label: { fontSize: 12, fontFamily: fonts.bold, color: colors.muted },
  prompt: { fontSize: 18, color: colors.text },
  options: { gap: 6 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 },
  optionChosen: { borderColor: colors.primary, backgroundColor: colors.selected },
  optionCorrect: { borderColor: palette.success, backgroundColor: palette.successSoft },
  optionWrong: { borderColor: colors.danger, backgroundColor: palette.dangerSoft },
  optionText: { fontSize: 16, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 10,
    fontSize: 16,
    color: colors.text,
  },
  explain: { fontSize: 13, color: colors.muted },
});
