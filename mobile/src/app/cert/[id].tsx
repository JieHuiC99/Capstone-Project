import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { ExamRunner, MockResultView } from "@/components/mock-exam";
import { CenteredLoading, ErrorMessage, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { getTest, submitTest, testHistory, type AttemptSummary, type CertAttempt } from "@/lib/cert";
import { clearRun, type Answers } from "@/lib/mock-exam";
import { useProfile } from "@/providers/profile-provider";

/**
 * A mock exam: while it is open, the timed exam (one question at a time); once submitted, the
 * result with pass or fail, section scores and the review (FR-CERT-01, FR-CERT-02, Phase 6).
 */
export default function CertTestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useProfile();
  const [attempt, setAttempt] = useState<CertAttempt | null>(null);
  const [history, setHistory] = useState<AttemptSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again

  useEffect(() => {
    getTest(Number(id))
      .then(setAttempt)
      .catch((e) => setError(errorMessage(e)));
  }, [id, retry]);

  // The score history under a finished exam (the one just sat included).
  const submitted = Boolean(attempt?.submitted_at);
  useEffect(() => {
    if (!submitted) return;
    testHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [submitted]);

  const send = useCallback(
    async (answers: Answers): Promise<boolean> => {
      setSubmitError(null);
      try {
        const done = await submitTest(Number(id), answers);
        await clearRun(Number(id));
        setAttempt(done);
        return true;
      } catch (e) {
        setSubmitError(errorMessage(e));
        return false;
      }
    },
    [id],
  );

  if (!attempt) {
    return error ? (
      <Screen>
        <ErrorMessage
          message={error}
          onRetry={() => {
            setError(null);
            setRetry((n) => n + 1);
          }}
        />
      </Screen>
    ) : (
      <CenteredLoading label="Opening the exam…" />
    );
  }

  return (
    <Screen>
      {submitted ? (
        <MockResultView attempt={attempt} history={history} />
      ) : (
        <ExamRunner attempt={attempt} language={profile?.target_language ?? "ja"} onSubmit={send} error={submitError} />
      )}
    </Screen>
  );
}
