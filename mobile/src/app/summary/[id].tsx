import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, EmptyState, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { getSessionReport, type SessionReport } from "@/lib/chat";
import { fonts, palette, type } from "@/theme";

const label = (s: string) =>
  s === "ai suggestion" ? "AI suggestions" : s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

/**
 * FR-CHAT-10: what happened in one conversation and what to do next. Built from the saved
 * feedback, level checks, mistake cards and "Say it again" scores; no model call.
 */
export default function SessionSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<SessionReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again

  useEffect(() => {
    getSessionReport(Number(id))
      .then(setReport)
      .catch((e) => setError(errorMessage(e)));
  }, [id, retry]);

  if (!report) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Putting your summary together…" />
    );
  }

  if (report.turns === 0) {
    return (
      <Screen>
        <EmptyState title="Nothing to sum up yet" body={report.next_step.text} emotion="thinking" />
        <Button title="Back to the conversation" onPress={() => router.back()} />
      </Screen>
    );
  }

  const next = report.next_step;
  const nextAction =
    next.kind === "review_mistakes"
      ? { title: "Review my mistake cards", href: "/study?custom=tag&tag=mistake" }
      : next.kind === "weak_points"
        ? { title: "Open weak points", href: "/weak-points" }
        : { title: "Try the 3D roleplay", href: "/street" as Href };
  const clean = report.grammar_errors === 0;

  return (
    <Screen>
      <FadeUp style={styles.hero}>
        <Lotl emotion={clean ? "excited" : "encouraging"} size="sm" decorative />
        <View style={{ gap: 2, flex: 1 }}>
          <Eyebrow>Recap of this chat</Eyebrow>
          <Text style={type.h1}>
            {report.turns} message{report.turns === 1 ? "" : "s"}
            {report.spoken ? ` · ${report.spoken} spoken` : ""}
          </Text>
          <Text style={styles.muted}>
            {clean ? "No grammar errors. Lovely!" : "Every fix makes the next one easier."}
          </Text>
        </View>
      </FadeUp>

      <FadeUp index={1}>
        <View style={styles.kpis}>
          <Kpi icon="construct-outline" value={report.grammar_errors} label="grammar fixes" />
          <Kpi icon="albums-outline" value={report.mistake_cards} label="cards added" />
          <Kpi
            icon="mic-outline"
            value={report.pronunciation.average ?? "–"}
            label={report.pronunciation.attempts ? "avg. say-again" : "no say-again yet"}
          />
        </View>
      </FadeUp>

      <FadeUp index={2}>
        <Card>
          <View style={styles.nextHead}>
            <Ionicons name="arrow-forward-circle" size={20} color={palette.roseDeep} />
            <Text style={type.h3}>Next step</Text>
          </View>
          <Body>{next.text}</Body>
          <Button title={nextAction.title} icon="play" onPress={() => router.push(nextAction.href as Href)} />
        </Card>
      </FadeUp>

      {report.grammar.length ? (
        <FadeUp index={3}>
          <Card>
            <Text style={type.h3}>What to watch</Text>
            {report.grammar.map((g) => (
              <View key={g.category} style={styles.item}>
                <Text style={styles.itemTitle}>
                  {label(g.category)} <Text style={styles.count}>{g.count}×</Text>
                </Text>
                {g.example.span ? (
                  <Text style={styles.fix}>
                    <Text style={styles.strike}>{g.example.span}</Text> → {g.example.fix}
                  </Text>
                ) : null}
                {g.example.explain ? <Text style={styles.muted}>{g.example.explain}</Text> : null}
              </View>
            ))}
            {report.rules_only_turns ? (
              <Text style={styles.muted}>
                {report.rules_only_turns} message{report.rules_only_turns === 1 ? " was" : "s were"} checked by the
                rules only, because the AI check was busy.
              </Text>
            ) : null}
          </Card>
        </FadeUp>
      ) : null}

      {report.phrasings.length ? (
        <FadeUp index={4}>
          <Card>
            <Text style={type.h3}>More natural ways to say it</Text>
            {report.phrasings.map((p, i) => (
              <View key={i} style={styles.item}>
                <Text style={styles.muted}>{p.text}</Text>
                <Text style={styles.itemTitle}>{p.natural}</Text>
              </View>
            ))}
          </Card>
        </FadeUp>
      ) : null}

      {report.stretch_words.length || report.words_met.length || report.simplified_replies ? (
        <FadeUp index={5}>
          <Card>
            <Text style={type.h3}>Your level</Text>
            {report.stretch_words.length ? (
              <Body>
                You used words above your level: {report.stretch_words.map((w) => `${w.surface} (${w.label})`).join(", ")}.
              </Body>
            ) : null}
            {report.words_met.length ? (
              <Body>
                Lotl's replies included: {report.words_met
                  .map((w) => {
                    const detail = [w.level, w.gloss].filter(Boolean).join(", ");
                    return detail ? `${w.surface} (${detail})` : w.surface;
                  })
                  .join(", ")}
                . Tap them in the conversation to add them to your cards.
              </Body>
            ) : null}
            {report.simplified_replies ? (
              <Text style={styles.muted}>
                {report.simplified_replies} repl{report.simplified_replies === 1 ? "y was" : "ies were"} simplified to
                keep to your level.
              </Text>
            ) : null}
          </Card>
        </FadeUp>
      ) : null}

      <Button title="Back to the conversation" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

function Kpi({ icon, value, label: text }: { icon: string; value: number | string; label: string }) {
  return (
    <View style={styles.kpi} accessibilityLabel={`${value} ${text}`}>
      <Ionicons name={icon as never} size={18} color={palette.roseDeep} />
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 16 },
  kpis: { flexDirection: "row", gap: 10 },
  kpi: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
  },
  kpiValue: { fontFamily: fonts.black, fontSize: 22, color: palette.ink },
  kpiLabel: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted, textAlign: "center" },
  nextHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  item: { gap: 2, paddingVertical: 6, borderTopWidth: 1, borderTopColor: palette.line },
  itemTitle: { fontFamily: fonts.semibold, fontSize: 16, color: palette.ink },
  count: { fontFamily: fonts.bold, color: palette.roseDeep },
  fix: { fontSize: 15, color: palette.ink },
  strike: { textDecorationLine: "line-through", color: palette.muted },
  muted: { fontSize: 13, color: palette.muted, fontFamily: fonts.medium },
});
