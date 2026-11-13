import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ForgettingCurve } from "@/components/charts";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { cardAction, getCardInfo, type CardAction, type CardInfo } from "@/lib/anki";
import { errorMessage } from "@/lib/api";
import { describeNextDue } from "@/lib/reviews";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const RATING = ["", "Again", "Hard", "Good", "Easy"];
const STATE = ["", "Learning", "Review", "Relearning"];
const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);

/** FR-FSRS-09: Anki's "card info": FSRS memory state, forgetting curve, history and actions. */
export default function CardInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useProfile();
  const [info, setInfo] = useState<CardInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<CardAction | null>(null);

  const load = useCallback(() => {
    getCardInfo(Number(id))
      .then(setInfo)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  useEffect(load, [load]);

  async function act(action: CardAction) {
    setBusy(action);
    setError(null);
    try {
      await cardAction(Number(id), action);
      load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (!info) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading card…" />
    );
  }
  const c = info.card;
  const isNew = !c.last_review;
  const leech = c.tags?.includes("leech");

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>{c.suspended ? (leech ? "Leech · suspended" : "Suspended") : isNew ? "New card" : STATE[c.state]}</Eyebrow>
        <Text style={styles.word}>{c.expression}</Text>
        <Body>{[c.reading, c.meaning].filter(Boolean).join(" · ")}</Body>
      </FadeUp>

      <Card style={styles.grid}>
        <Stat label="Recall now" value={pct(info.recall_now)} />
        <Stat label="Stability" value={info.stability ? `${info.stability.toFixed(1)} d` : "–"} />
        <Stat label="Difficulty" value={info.difficulty ? `${info.difficulty.toFixed(1)} / 10` : "–"} />
        <Stat label="Lapses" value={String(c.lapses ?? 0)} />
        <Stat label="Reviews" value={String(info.reviews)} />
        <Stat label="Due" value={isNew || c.suspended ? "–" : describeNextDue(c.due)} />
      </Card>

      {info.curve ? (
        <Card style={{ gap: 6 }}>
          <Text style={styles.section}>If you don&apos;t review it</Text>
          <ForgettingCurve points={info.curve} target={profile?.desired_retention ?? 0.9} />
          <Text style={type.micro}>
            FSRS&apos;s predicted chance of remembering this word, falling over time. The dashed line is your
            target; the card comes back when it gets close.
          </Text>
        </Card>
      ) : null}

      {leech ? (
        <Text style={styles.warn}>
          You forgot this word {c.lapses} times, so it was suspended. Try a memory trick or an example sentence, then
          unsuspend it.
        </Text>
      ) : null}

      <View style={styles.actions}>
        {c.suspended ? (
          <Button title="Unsuspend" onPress={() => act("unsuspend")} loading={busy === "unsuspend"} />
        ) : (
          <Button title="Suspend" variant="secondary" onPress={() => act("suspend")} loading={busy === "suspend"} />
        )}
        <Button title="Bury until tomorrow" variant="secondary" onPress={() => act("bury")} loading={busy === "bury"} />
        <Button title="Reset (learn again)" variant="secondary" onPress={() => act("reset")} loading={busy === "reset"} />
      </View>
      <ErrorMessage message={error} />

      {info.history.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={styles.section}>Review history</Text>
          {info.history.map((h) => (
            <View key={h.reviewed_at} style={styles.historyRow}>
              <Text style={type.micro}>{new Date(h.reviewed_at).toLocaleDateString()}</Text>
              <Text style={[styles.rating, h.rating === 1 && { color: palette.danger }]}>{RATING[h.rating]}</Text>
              <Text style={type.micro}>recall before {pct(h.recall_before)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Text style={type.micro}>Source: {info.source}</Text>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.micro}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  word: { fontFamily: fonts.black, fontSize: 34, color: palette.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "space-between" },
  stat: { width: "30%", minWidth: 90 },
  statValue: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  section: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  actions: { gap: 10 },
  warn: { fontFamily: fonts.semibold, color: palette.warn, backgroundColor: palette.warnSoft, padding: 12, borderRadius: 12 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  rating: { fontFamily: fonts.semibold, fontSize: 13, color: palette.ink },
});
