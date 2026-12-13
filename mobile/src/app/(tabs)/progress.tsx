import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BadgeMedal } from "@/components/badge-medal";
import { ReviewHeatmap } from "@/components/heatmap";
import { getHeatmap, type Heatmap } from "@/lib/deck-tools";
import { ReviewsBarChart, ScoreLineChart, StateBar } from "@/components/charts";
import { AnimatedBar, CountUp, FadeUp, FloatingBlob, GrowIn, ProgressRing, Shimmer } from "@/components/motion";
import {
  Body,
  Button,
  Card,
  Chip,
  ErrorMessage,
  Grid,
  HeroBand,
  PageHeader,
  PressCard,
  Screen,
  Segmented,
  StatTile,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { ForecastBars, SkillsRadar } from "@/components/learner-model";
import { getLearnerModel, type LearnerModel } from "@/lib/learner-model";
import { getStats, MIN_RECALL_REVIEWS, weekSummary, wordMilestone, type Stats } from "@/lib/stats";
import { useLayout } from "@/hooks/use-layout";
import { fonts, palette, type } from "@/theme";
import { EXAM_NAME } from "@/lib/languages";
import { useProfile } from "@/providers/profile-provider";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "–" : `${Math.round(value * 100)}%`;

/** Progress dashboard (FR-DASH-01, FR-DASH-02); every figure comes from the review logs. */
export default function ProgressScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [model, setModel] = useState<LearnerModel | null>(null);
  const [heat, setHeat] = useState<Heatmap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const layout = useLayout();
  const language = useProfile().profile?.target_language ?? "ja";
  const [segment, setSegment] = useState<Segment>(lastSegment);
  const pickSegment = (value: Segment) => {
    lastSegment = value;
    setSegment(value);
  };

  // Also called by "Try again": expo-router's useFocusEffect does not re-run while focused.
  const load = useCallback(() => {
    getStats(30)
      .then(setStats)
      .catch((e) => setError(errorMessage(e)));
    getLearnerModel()
      .then(setModel)
      .catch(() => setModel(null)); // optional section: the rest of Progress still shows
    getHeatmap()
      .then(setHeat)
      .catch(() => setHeat(null));
  }, []);
  useFocusEffect(load);

  if (!stats) {
    return error ? (
      <Screen safeTop>
        <ErrorMessage message={error} onRetry={() => { setError(null); load(); }} />
      </Screen>
    ) : (
      <ProgressSkeleton />
    );
  }

  const ret = stats.retention;
  const reviewsTotal = stats.reviews_per_day.reduce((sum, d) => sum + d.count, 0);
  const mockPoints = stats.mock_tests.map((m) => ({
    date: m.date,
    percent: (100 * m.score) / m.max_score,
  }));
  const readiness = stats.readiness.value;

  const { wide } = layout;
  // The summary hero: this week in one line, from the learner's own reviews, talks and readiness.
  const summary = weekSummary(stats);
  const due = stats.cards.due_now;
  const milestone = wordMilestone(stats.coverage.in_review, stats.coverage.items);
  const headerEl = (
    <HeroBand
      eyebrow="Progress"
      title={summary.line}
      body={
        summary.empty
          ? "Nothing yet this week. A few cards or one chat with Lotl starts your numbers."
          : "Keep it going: a little every day beats a lot once in a while."
      }
      emotion={summary.empty ? "happy" : "proud"}
      action={
        due > 0
          ? { title: `Review ${due} due card${due === 1 ? "" : "s"}`, icon: "play", onPress: () => router.push("/study" as Href) }
          : { title: "Talk with Lotl", icon: "chatbubbles", onPress: () => router.push("/chat" as Href) }
      }
      testID="progress-hero"
    />
  );
  const wordsEl = (
    <Section index={2} title="Words learned" note={`${milestone.learned} of ${milestone.total}`}>
      <AnimatedBar value={milestone.progress} height={12} />
      <Body>{milestone.label}</Body>
      <Text style={type.micro}>
        {stats.coverage.level} words that have reached the Review stage count as learned.
      </Text>
    </Section>
  );
  const heatEl = (
    <>
      {heat ? (
        <FadeUp index={1}>
          <Card style={{ gap: 10 }}>
            <View style={styles.calendarHead}>
              <Text style={[type.h2, { flexShrink: 1 }]}>Study calendar</Text>
              <Chip label="Browse cards" icon="search-outline" onPress={() => router.push("/cards" as Href)} />
            </View>
            <ReviewHeatmap data={heat} />
          </Card>
        </FadeUp>
      ) : null}
    </>
  );
  const heroEl = (
    <>
      <FadeUp index={1}>
        <Card stamp style={styles.hero}>
          <FloatingBlob size={160} style={{ right: -50, bottom: -60 }} />
          <ProgressRing value={(readiness ?? 0) / 100} size={124} stroke={13}>
            {readiness === null ? (
              <Text style={styles.ringValue}>–</Text>
            ) : (
              <CountUp value={readiness} style={styles.ringValue} />
            )}
            <Text style={type.micro}>readiness</Text>
          </ProgressRing>
          <View style={styles.heroText}>
            <Text style={type.h2}>{stats.coverage.level} exam readiness</Text>
            <Text style={[type.body, { fontSize: 14 }]}>
              An estimate from your word coverage, recall and latest mock test, not a pass prediction.
            </Text>
          </View>
        </Card>
      </FadeUp>
    </>
  );
  const tilesEl = (
    <>
      <FadeUp index={2} style={styles.tiles}>
        <StatTile label="Streak" hint="in a row">
          <CountUp value={stats.streak} suffix={stats.streak === 1 ? " day" : " days"} style={styles.tileValue} />
        </StatTile>
        <StatTile
          label="Measured recall"
          hint={
            ret.n >= MIN_RECALL_REVIEWS
              ? `n=${ret.n}, target ${percent(stats.desired_retention)}`
              : `${ret.n} of ${MIN_RECALL_REVIEWS} reviews needed`
          }
        >
          {ret.rate == null || ret.n < MIN_RECALL_REVIEWS ? (
            <Text style={styles.tileValue}>–</Text>
          ) : (
            <CountUp value={Math.round(ret.rate * 100)} suffix="%" style={styles.tileValue} />
          )}
        </StatTile>
        <StatTile label="Due now" hint={`${stats.cards.total} cards`}>
          <CountUp value={stats.cards.due_now} style={styles.tileValue} />
        </StatTile>
      </FadeUp>
    </>
  );
  const forecastEl = model ? (
    <>
      <Section
            index={2}
            title="Memory forecast"
            note={model.expected_recall === null ? undefined : `recall now ${Math.round(model.expected_recall * 100)}%`}
          >
            <Text style={[type.body, { fontSize: 14 }]}>
              Cards that reach your recall target each day, so they need a review then.
            </Text>
            <ForecastBars forecast={model.forecast} />
          </Section>
    </>
  ) : null;
  const skillsEl = model ? (
    <>
          <Section index={2} title="Skills">
            <SkillsRadar skills={model.skills} />
          </Section>
    </>
  ) : null;
  const riskEl = model?.at_risk.length ? (
    <>
          {model.at_risk.length ? (
            <Section index={2} title="Words at risk" note="lowest recall now">
              {model.at_risk.slice(0, 5).map((w) => (
                <View key={w.card_id} style={styles.riskRow}>
                  <Text style={styles.riskWord}>{w.expression}</Text>
                  <Text style={[type.micro, { flexShrink: 1 }]}>{w.reading !== w.expression ? w.reading : ""}</Text>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.riskRecall}>{Math.round(w.recall * 100)}%</Text>
                </View>
              ))}
              <Button title="Review now" variant="secondary" onPress={() => router.push("/study" as Href)} />
            </Section>
          ) : null}
    </>
  ) : null;
  const weakEl = (
    <>
      <FadeUp index={2}>
        <PressCard
          accessibilityLabel="Open my weak points"
          onPress={() => router.push("/weak-points" as Href)}
          tint={palette.roseSoft}
          style={styles.weakLink}
        >
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>My weak points</Text>
            <Text style={[type.body, { fontSize: 14 }]}>
              Your recurring mistakes, and how their flashcards are going.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={palette.roseDeep} />
        </PressCard>
      </FadeUp>
    </>
  );
  const badgesEl = (
    <>
      <Section
        index={3}
        title="Badges"
        collapsible
        note={`${stats.badges.filter((b) => b.earned).length} of ${stats.badges.length}`}
      >
        <View style={styles.badges}>
          {stats.badges.map((badge, i) => (
            <BadgeMedal key={badge.id} badge={badge} index={i} />
          ))}
        </View>
      </Section>
    </>
  );
  const reviewsEl = (
    <>
      <Section index={3} title={`Reviews, last ${stats.days} days`} note={`${reviewsTotal} in total`}>
        <GrowIn>
          <ReviewsBarChart data={stats.reviews_per_day} />
        </GrowIn>
      </Section>
    </>
  );
  const recallEl = (
    <>
      <Section index={4} title="Recall of review cards">
        {ret.n >= MIN_RECALL_REVIEWS ? (
          <>
            <Text style={styles.big}>{percent(ret.rate)}</Text>
            <Body>
              {ret.recalled} of {ret.n} reviews remembered (95% CI {percent(ret.ci95?.[0])}–
              {percent(ret.ci95?.[1])}). Lotl predicted {percent(ret.predicted_recall)}; your target is{" "}
              {percent(stats.desired_retention)}.
            </Body>
          </>
        ) : (
          <Body>
            {`Recall appears after ${MIN_RECALL_REVIEWS} reviews of cards in the Review stage (you have ${ret.n}). Cards reach that stage after their first few days of learning.`}
          </Body>
        )}
        <Text style={type.micro}>
          {`How it is calculated: of your reviews of cards that had already left the learning steps, the share you remembered (any rating except Again). Fewer than ${MIN_RECALL_REVIEWS} reviews say more about luck than memory, so it is not shown before then.`}
        </Text>
      </Section>
    </>
  );
  const stageEl = (
    <>
      <Section index={5} title="Cards by stage">
        <StateBar
          parts={[
            { label: "Learning", value: stats.cards.learning, color: palette.blush },
            { label: "Review", value: stats.cards.review, color: palette.turquoise },
            { label: "Relearning", value: stats.cards.relearning, color: palette.danger },
          ]}
        />
        <Body>
          {stats.coverage.in_review} of {stats.coverage.items} {stats.coverage.level} words are in the
          Review stage ({percent(stats.coverage.rate)}).
        </Body>
      </Section>
    </>
  );
  const mockEl = (
    <>
      <Section index={6} title="Mock tests">
        {mockPoints.length ? (
          <GrowIn>
            <ScoreLineChart points={mockPoints} />
          </GrowIn>
        ) : (
          <Body>Take a mock test to see your scores here.</Body>
        )}
      </Section>
    </>
  );
  const speakEl = (
    <>
      <Section index={7} title="Speaking practice (30 days)">
        <Body>
          {stats.voice_practice.n
            ? `${stats.voice_practice.n} attempts, average score ${stats.voice_practice.mean_score}.`
            : "No speaking practice yet."}
        </Body>
      </Section>
    </>
  );
  const howEl = (
    <>
      <Section index={8} title="How readiness is calculated" collapsible startClosed>
        <Body>
          Coverage {percent(stats.readiness.components.coverage)} × 0.4, recall{" "}
          {percent(stats.readiness.components.retention)} × 0.3, latest mock{" "}
          {percent(stats.readiness.components.mock)} × 0.3 (missing parts are left out). It is an
          estimate, not a prediction of passing {EXAM_NAME[language]}.
        </Body>
      </Section>
    </>
  );

  if (wide) {
    // Laptop dashboard: key figures first, the calendar across, then charts in pairs.
    return (
      <Screen wide>
        {headerEl}
        <Grid columns={2} gap={20}>
          {heroEl}
          {tilesEl}
        </Grid>
        {heatEl}
        <Grid columns={2} gap={20}>
          {wordsEl}
          {forecastEl}
          {skillsEl}
          {riskEl}
          {weakEl}
          {reviewsEl}
          {stageEl}
          {mockEl}
          {recallEl}
          {speakEl}
        </Grid>
        {badgesEl}
        {howEl}
      </Screen>
    );
  }

  // Phone: key figures on top, then one chunk at a time instead of 13 cards in a row
  // (progressive disclosure, 4 Dec phone layout).
  return (
    <Screen>
      <PageHeader title="Progress" />
      {headerEl}
      {heroEl}
      <FadeUp index={2}>
        <Card style={styles.kpis}>
          <Kpi label="Streak" value={`${stats.streak} d`} />
          <Kpi
            label="Recall"
            value={ret.n >= MIN_RECALL_REVIEWS ? percent(ret.rate) : "–"}
            hint={ret.n >= MIN_RECALL_REVIEWS ? `n=${ret.n}` : `${ret.n} of ${MIN_RECALL_REVIEWS} reviews needed`}
          />
          <Kpi label="Due now" value={String(stats.cards.due_now)} hint={`${stats.cards.total} cards`} />
        </Card>
      </FadeUp>
      <Segmented options={SEGMENTS} value={segment} onChange={pickSegment} />
      {segment === "overview" ? (
        <>
          {heatEl}
          {wordsEl}
          {forecastEl}
          {badgesEl}
        </>
      ) : segment === "memory" ? (
        <>
          {riskEl}
          {weakEl}
          {stageEl}
          {reviewsEl}
          {recallEl}
        </>
      ) : (
        <>
          {skillsEl}
          {mockEl}
          {speakEl}
          {howEl}
        </>
      )}
    </Screen>
  );
}

/** Phone: one compact figure in the key-figures row. */
function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.kpi} accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ""}`}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={type.micro}>{label}</Text>
      {hint ? <Text style={styles.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

type Segment = "overview" | "memory" | "exam";
const SEGMENTS: { value: Segment; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "memory", label: "Memory" },
  { value: "exam", label: "Exam & voice" },
];
/** The chosen segment is kept while the app is open, so returning to Progress lands there. */
let lastSegment: Segment = "overview";

function Section({
  title,
  note,
  index,
  children,
  collapsible,
  startClosed,
}: {
  title: string;
  note?: string;
  index: number;
  children: ReactNode;
  /** Progressive disclosure: secondary detail can be folded away. */
  collapsible?: boolean;
  startClosed?: boolean;
}) {
  const [open, setOpen] = useState(!startClosed);
  const head = (
    <View style={styles.sectionHead}>
      <Text style={[type.h3, { flexShrink: 1 }]}>{title}</Text>
      <View style={styles.sectionNote}>
        {note ? <Text style={[type.micro, { flexShrink: 1, textAlign: "right" }]}>{note}</Text> : null}
        {collapsible ? (
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={palette.muted} />
        ) : null}
      </View>
    </View>
  );
  return (
    // flexGrow, not flex: 1. Cards in a grid row still match heights, but a card never shrinks
    // below its content (flex: 1 let the badges spill over the next card on a laptop).
    <FadeUp index={index} style={{ flexGrow: 1 }}>
      <Card style={{ flexGrow: 1 }}>
        {collapsible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${title}, ${open ? "hide" : "show"}`}
            onPress={() => setOpen((v) => !v)}
          >
            {head}
          </Pressable>
        ) : (
          head
        )}
        {open ? children : null}
      </Card>
    </FadeUp>
  );
}

/** Placeholder blocks while the figures load (perceived speed; replaces a lone spinner). */
function ProgressSkeleton() {
  return (
    <Screen wide safeTop>
      <Shimmer height={34} width="45%" />
      <Shimmer height={150} radius={18} />
      <Shimmer height={90} radius={18} />
      <Shimmer height={220} radius={18} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16, overflow: "hidden" },
  heroText: { flex: 1, minWidth: 140, gap: 4 },
  calendarHead: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  ringValue: { fontFamily: fonts.black, fontSize: 30, color: palette.ink },
  tiles: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  tileValue: { fontFamily: fonts.black, fontSize: 24, color: palette.ink },
  kpis: { flexDirection: "row", paddingVertical: 14 },
  kpi: { flex: 1, alignItems: "center", gap: 2 },
  kpiValue: { fontFamily: fonts.black, fontSize: 22, color: palette.ink },
  kpiHint: { fontFamily: fonts.medium, fontSize: 11, color: palette.muted },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  sectionNote: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  big: { fontFamily: fonts.black, fontSize: 30, color: palette.ink },
  riskRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  riskWord: { fontSize: 18, fontWeight: "700", color: palette.ink, flexShrink: 1 },
  riskRecall: { fontFamily: fonts.bold, color: palette.danger },
  weakLink: { flexDirection: "row", alignItems: "center", gap: 12 },
  badges: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
});
