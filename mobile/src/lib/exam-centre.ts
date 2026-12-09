import type { AttemptSummary } from "./cert";
import type { PaperAttempt } from "./exam";

/**
 * The Exam centre (Phase 6, FR-CERT-03/04): wording and lists built from the learner's own data,
 * with an honest empty state for each. Nothing here is a made-up figure.
 */

export type Countdown = { title: string; body: string; state: "counting" | "today" | "past" | "none" };

/** The hero line: "23 days to JLPT N5", or what to do when there is no date (or it has passed). */
export function countdown(daysLeft: number | undefined, examDate: string | null, examName: string): Countdown {
  if (!examDate || daysLeft === undefined) {
    return {
      title: `Get ready for ${examName}`,
      body: "Set your exam date to start a countdown and see how many new cards a day you need.",
      state: "none",
    };
  }
  if (daysLeft < 0) {
    return { title: "Your exam date has passed", body: "Set your next exam date to plan again.", state: "past" };
  }
  if (daysLeft === 0) {
    return { title: `${examName} is today`, body: "Good luck. Rest, eat, and trust your reviews.", state: "today" };
  }
  return {
    title: `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to ${examName}`,
    body: `Exam day: ${formatDate(examDate)}. Mock exams and past papers show where you stand.`,
    state: "counting",
  };
}

/** "2026-12-06" -> "6 Dec 2026", without the time zone shifting the day. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export type Badge = "pass" | "notyet" | "progress" | null;

export type AttemptRow = {
  key: string;
  kind: "mock" | "paper";
  title: string;
  subtitle: string;
  score: string;
  badge: Badge;
  when: number;
  /** Route params for the row's screen. */
  target: { pathname: "/cert/[id]" | "/paper/[id]"; id: number };
};

/** Mock exams and past papers together, newest first (the Exam centre's history). */
export function attemptRows(mocks: AttemptSummary[], papers: PaperAttempt[], limit = 8): AttemptRow[] {
  const rows: AttemptRow[] = [
    ...mocks
      .filter((m) => m.submitted_at)
      .map((m): AttemptRow => {
        const when = new Date(m.submitted_at as string).getTime();
        return {
          key: `mock-${m.id}`,
          kind: "mock",
          title: `Mock exam ${m.level}`,
          subtitle: new Date(when).toLocaleDateString(),
          score: m.percent === null || m.percent === undefined ? "" : `${m.percent}%`,
          badge: m.passed === true ? "pass" : m.passed === false ? "notyet" : null,
          when,
          target: { pathname: "/cert/[id]", id: m.id },
        };
      }),
    ...papers.map((p): AttemptRow => {
      const when = new Date(p.marked_at ?? p.created_at).getTime();
      const result = p.result;
      return {
        key: `paper-${p.id}`,
        kind: "paper",
        title: p.label,
        subtitle: `${p.exam_name} · ${new Date(when).toLocaleDateString()}`,
        score: result ? `${result.total}/${result.total_max}` : "",
        badge: !result ? "progress" : result.passed === true ? "pass" : result.passed === false ? "notyet" : null,
        when,
        target: { pathname: "/paper/[id]", id: p.id },
      };
    }),
  ];
  return rows.sort((a, b) => b.when - a.when).slice(0, limit);
}

export type PathStep = { id: "mock" | "paper" | "weak"; title: string; line: string; status: string; done: boolean };

/** Mock exam → past paper → weak points, each with how far the learner is (from real counts). */
export function pathSteps(input: {
  mocks: AttemptSummary[];
  papers: PaperAttempt[];
  weakCount: number | null;
}): PathStep[] {
  const finished = input.mocks.filter((m) => m.submitted_at);
  const last = finished[0]; // the API lists newest first
  const marked = input.papers.filter((p) => p.result).length;
  return [
    {
      id: "mock",
      title: "Mock exam",
      line: "A timed practice exam in the style of the real one.",
      status: last ? `${finished.length} taken · last ${last.percent ?? "–"}%` : "Not taken yet",
      done: finished.length > 0,
    },
    {
      id: "paper",
      title: "Past paper",
      line: "An official paper, marked with the real pass rules.",
      status: marked ? `${marked} marked` : "None yet",
      done: marked > 0,
    },
    {
      id: "weak",
      title: "Weak points",
      line: "Fix the grammar and words you keep missing.",
      status: input.weakCount === null ? "–" : input.weakCount ? `${input.weakCount} to fix` : "Nothing flagged",
      done: input.weakCount === 0,
    },
  ];
}
