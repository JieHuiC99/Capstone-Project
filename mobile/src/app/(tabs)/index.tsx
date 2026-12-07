import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Lotl } from "@/components/lotl";
import { BadgeMedal } from "@/components/badge-medal";
import { Confetti, CountUp, FadeUp, FloatingBlob, ProgressRing } from "@/components/motion";
import { EXPLORE, FeatureTiles, visibleTiles } from "@/components/feature-tiles";
import { Button, Card, Chip, Eyebrow, Grid, PageHeader, PressCard, Screen, StatTile } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { useFeatures } from "@/lib/features";
import { cacheQueue, syncPending } from "@/lib/offline";
import { scheduleReviewReminder } from "@/lib/reminders";
import { getDueQueue } from "@/lib/reviews";
import { markBadgesSeen, newlyEarned, seenBadges, type Badge } from "@/lib/badges";
import { ALPHABET, GREETING } from "@/lib/languages";
import { cameBack, LOTL_LINES } from "@/lib/lotl-lines";
import { levelLabel } from "@/lib/profile";
import { getStats, goalProgress, type Stats } from "@/lib/stats";
import { myAssignments } from "@/lib/tutoring";
import { useProfile } from "@/providers/profile-provider";
import { fonts, gradients, palette, radius, shadows, type } from "@/theme";

const KANA = "/kana" as Href; // typed routes regenerate on the next `expo start`

/**
 * Home: today's goal and reviews first, then a short summary and the "Explore Lotl" feature
 * tiles. On a laptop-wide window the same pieces sit in a two-column layout (4 Dec).
 */
export default function HomeScreen() {
  const { profile } = useProfile();
  const { wide, columns, width } = useLayout();
  const narrow = width < 360; // small phones: a smaller Lotl leaves the greeting room
  const features = useFeatures();
  const [dueCount, setDueCount] = useState<number | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [fresh, setFresh] = useState<Badge[]>([]);
  const [fromTutor, setFromTutor] = useState(0);
  const userId = profile?.user_id;

  // Refresh whenever the learner returns to this screen.
  useFocusEffect(
    useCallback(() => {
      syncPending()
        .catch(() => undefined)
        .then(() => getDueQueue())
        .then((queue) => {
          setDueCount(queue.due_count);
          void cacheQueue(queue.cards); // for offline review (FR-FSRS-05)
          // FR-FSRS-04: reminder at the chosen time on the first day cards are due.
          void scheduleReviewReminder({
            enabled: Boolean(profile?.reminder_enabled),
            time: profile?.reminder_time ?? null,
            dueCount: queue.due_count,
            nextDue: queue.next_due,
          }).catch(() => undefined);
        })
        .catch(() => setDueCount(null));
      // FR-TUTOR-02: word lists the learner's tutor sent and they haven't added yet.
      myAssignments()
        .then((list) => setFromTutor(list.filter((a) => !a.accepted).length))
        .catch(() => setFromTutor(0));
      getStats(7)
        .then(async (s) => {
          setStats(s);
          // FR-UI-05: celebrate badges earned since the last visit (first visit: just remember).
          if (!userId) return;
          const seen = await seenBadges(userId);
          if (seen) setFresh(newlyEarned(s.badges, seen));
          await markBadgesSeen(userId, s.badges);
        })
        .catch(() => setStats(null));
    }, [profile?.reminder_enabled, profile?.reminder_time, profile?.target_language, userId]),
  );

  if (!profile) return null;

  const cjk = profile.target_language === "ja" || profile.target_language === "zh";
  const sep = cjk ? "、" : ", ";
  const name = profile.display_name ? `${sep}${profile.display_name}` : "";
  const reviewedThisWeek = stats?.reviews_per_day.reduce((sum, d) => sum + d.count, 0) ?? null;
  const recall = stats?.retention.rate;
  const today = stats?.today;
  const progress = today ? goalProgress(today) : 0;
  const talked = today ? today.conversation_turns + today.practice_attempts : 0;
  const away =
    !!stats &&
    cameBack(stats.reviews_per_day, stats.today.reviews, stats.reviews_per_day.at(-1)?.date ?? "", stats.cards.review + stats.cards.relearning > 0);

  const greeting = (
    <FadeUp style={styles.greeting}>
      {/* minWidth: the text keeps room for whole words; Lotl and its bubble never shrink. */}
      <View style={styles.greetingText}>
        <Eyebrow>{levelLabel(profile.level)}</Eyebrow>
        <Text style={wide ? type.mega : type.h1}>
          {GREETING[profile.target_language] ?? GREETING.ja}
          {name}!
        </Text>
        {stats ? (
          <View style={styles.chips}>
            <Chip icon="flame-outline" label={`${stats.streak}-day streak`} tone="sun" />
            {today?.goal_met ? <Chip icon="checkmark-circle-outline" label="Goal met" tone="turquoise" /> : null}
          </View>
        ) : null}
      </View>
      {/* Lotl reflects the day: celebrating a goal or badge, glad you're back, or just hello. */}
      <Lotl
        emotion={today?.goal_met || fresh.length ? "excited" : away ? "sad" : "happy"}
        say={away ? LOTL_LINES.welcomeBack : wide ? "What shall we try today?" : undefined}
        size={wide ? "lg" : "md"}
        decorative={!away && !wide}
      />
    </FadeUp>
  );

  const tutorCards = (
    <>
      {profile.role === "tutor" ? (
        <PressCard onPress={() => router.push("/tutor-dashboard" as Href)} accessibilityLabel="Open the tutor dashboard">
          <Text style={type.h3}>Tutor dashboard</Text>
          <Text style={type.micro}>Your linked learners: their shared progress, and word lists to send them.</Text>
        </PressCard>
      ) : null}
      {fromTutor ? (
        <PressCard onPress={() => router.push("/tutors" as Href)} tint={palette.turquoiseSoft} accessibilityLabel="Words from your tutor">
          <Text style={type.h3}>From your tutor</Text>
          <Text style={type.micro}>
            {fromTutor} new word list{fromTutor === 1 ? "" : "s"} to add to your cards.
          </Text>
        </PressCard>
      ) : null}
    </>
  );

  const freshBadge = fresh.length ? (
    <FadeUp>
      <Card stamp tint={palette.roseSoft} style={styles.fresh}>
        <BadgeMedal badge={fresh[0]} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type.h3}>New badge: {fresh[0].title}</Text>
          <Text style={[type.body, { fontSize: 14 }]}>{fresh[0].description}</Text>
          {fresh.length > 1 ? <Text style={type.micro}>and {fresh.length - 1} more in Progress</Text> : null}
        </View>
      </Card>
      <Confetti />
    </FadeUp>
  ) : null;

  // FR-UI-02: daily goal ring
  const goal = (
    <FadeUp index={1}>
      <Card stamp style={styles.goal}>
        <FloatingBlob size={150} style={{ right: -40, top: -50 }} />
        <ProgressRing value={progress} size={112} stroke={12} color={palette.rose} track={palette.roseSoft}>
          <CountUp value={Math.round(progress * 100)} suffix="%" style={styles.ringValue} />
          <Text style={type.micro}>today</Text>
        </ProgressRing>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={type.h2}>Daily goal</Text>
          <GoalLine
            done={(today?.reviews ?? 0) >= (today?.goal.reviews ?? 10)}
            text={`${Math.min(today?.reviews ?? 0, today?.goal.reviews ?? 10)}/${today?.goal.reviews ?? 10} reviews`}
          />
          <GoalLine done={talked >= 1} text={talked >= 1 ? "Spoke or chatted" : "1 chat or speaking try"} />
        </View>
      </Card>
    </FadeUp>
  );

  const kana =
    profile.study_kana && profile.target_language !== "en" ? (
      <FadeUp index={2}>
        <PressCard
          onPress={() => router.push(KANA)}
          tint={palette.turquoiseSoft}
          accessibilityLabel={`Start with ${ALPHABET[profile.target_language].name}`}
          style={styles.row}
        >
          <Text style={styles.kanaGlyph}>{ALPHABET[profile.target_language].glyph}</Text>
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>Start with {ALPHABET[profile.target_language].name}</Text>
            <Text style={type.body}>{ALPHABET[profile.target_language].pitch}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={palette.ink} />
        </PressCard>
      </FadeUp>
    ) : null;

  const due = (
    <FadeUp index={3}>
      <Card style={styles.due}>
        <View style={{ flex: 1 }}>
          <Text style={type.micro}>Flashcards due now</Text>
          {dueCount === null ? <Text style={styles.dueValue}>–</Text> : <CountUp value={dueCount} style={styles.dueValue} />}
        </View>
        <View style={{ flex: 1.3 }}>
          <Button title={dueCount ? "Start review" : "Check flashcards"} onPress={() => router.navigate("/review")} />
        </View>
      </Card>
    </FadeUp>
  );

  const statTiles = (
    <FadeUp index={4} style={styles.tiles}>
      <StatTile label="Reviews this week">
        {reviewedThisWeek === null ? <Text style={styles.tileValue}>–</Text> : <CountUp value={reviewedThisWeek} style={styles.tileValue} />}
      </StatTile>
      <StatTile label="Measured recall">
        {recall == null ? <Text style={styles.tileValue}>–</Text> : <CountUp value={Math.round(recall * 100)} suffix="%" style={styles.tileValue} />}
      </StatTile>
      <StatTile label="Readiness">
        {stats?.readiness.value == null ? <Text style={styles.tileValue}>–</Text> : <CountUp value={stats.readiness.value} style={styles.tileValue} />}
      </StatTile>
    </FadeUp>
  );

  // Headline features as inviting tiles (4 Dec feedback: make features more interesting to explore).
  const explore = (
    <>
      <FadeUp index={5} style={styles.exploreHead}>
        <Text style={type.h2}>Explore Lotl</Text>
        <Text style={type.micro}>All activities are in Learn</Text>
      </FadeUp>
      <FadeUp index={6}>
        <FeatureTiles tiles={visibleTiles(EXPLORE, features)} columns={columns} layout={wide ? "grid" : "carousel"} />
      </FadeUp>
    </>
  );

  if (wide) {
    // Laptop layout: greeting band, then "today" on the left and progress on the right.
    return (
      <Screen wide>
        {/* The language chips get their own row: beside the greeting they took half its width. */}
        <LanguageSwitcher />
        {greeting}
        {tutorCards}
        {freshBadge}
        <Grid columns={2} gap={20}>
          <View style={styles.stack}>
            {due}
            {kana}
          </View>
          <View style={styles.stack}>
            {goal}
            {statTiles}
          </View>
        </Grid>
        {explore}
      </Screen>
    );
  }

  // Phone hero: greeting, Lotl and the one main action (Fitts's law: big, low, first).
  const hasDue = (dueCount ?? 0) > 0;
  const hero = (
    <FadeUp>
      <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <FloatingBlob size={170} colors={["rgba(255,255,255,0.55)", "rgba(127,224,214,0.35)"] as const} style={{ right: -50, top: -60 }} />
        <View style={styles.heroTop}>
          <View style={{ flex: 1, gap: 4 }}>
            <Eyebrow color={palette.roseDeep}>{levelLabel(profile.level)}</Eyebrow>
            {/* Two pieces so a narrow phone breaks between greeting and name, not inside a word. */}
            <View style={[styles.greetingLine, !cjk && { columnGap: 8 }]}>
              <Text style={type.h1}>
                {GREETING[profile.target_language] ?? GREETING.ja}
                {profile.display_name ? sep.trim() : "!"}
              </Text>
              {profile.display_name ? <Text style={type.h1}>{profile.display_name}!</Text> : null}
            </View>
            <Text style={styles.heroLine}>
              {away ? LOTL_LINES.welcomeBack : hasDue ? `${dueCount} cards are ready for you.` : "All caught up. Fancy a chat?"}
            </Text>
          </View>
          <Lotl emotion={today?.goal_met || fresh.length ? "excited" : away ? "sad" : "happy"} size={narrow ? "sm" : "md"} decorative />
        </View>
        <PressCard
          onPress={() => (hasDue ? router.navigate("/review") : router.push("/chat"))}
          accessibilityLabel={hasDue ? `Review ${dueCount} cards` : "Start a conversation"}
          tint={palette.ink}
          style={styles.heroButton}
        >
          <Ionicons name={hasDue ? "albums" : "chatbubbles"} size={20} color="#FFFFFF" />
          <Text style={styles.heroButtonText}>{hasDue ? `Review ${dueCount} cards` : "Start a conversation"}</Text>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </PressCard>
      </LinearGradient>
    </FadeUp>
  );

  // Phone: goal ring and the three figures in one row instead of four stacked cards.
  const compact = (
    <FadeUp index={1}>
      <Card style={styles.compact}>
        <ProgressRing value={progress} size={64} stroke={8} color={palette.rose} track={palette.roseSoft}>
          <Text style={styles.compactRing}>{Math.round(progress * 100)}%</Text>
        </ProgressRing>
        <Mini label="Goal" value={today?.goal_met ? "Met" : `${Math.min(today?.reviews ?? 0, today?.goal.reviews ?? 10)}/${today?.goal.reviews ?? 10}`} />
        <Mini label="7 days" value={reviewedThisWeek == null ? "–" : String(reviewedThisWeek)} />
        <Mini label="Recall" value={recall == null ? "–" : `${Math.round(recall * 100)}%`} />
        <Mini label="Ready" value={stats?.readiness.value == null ? "–" : String(stats.readiness.value)} />
      </Card>
    </FadeUp>
  );

  return (
    <Screen>
      <PageHeader
        right={stats ? <Chip icon="flame-outline" label={`${stats.streak}-day streak`} tone="sun" /> : null}
      />
      <LanguageSwitcher />
      {hero}
      {tutorCards}
      {freshBadge}
      {compact}
      {kana}
      {explore}
    </Screen>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.mini} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.miniValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      <Text style={styles.miniLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function GoalLine({ done, text }: { done: boolean; text: string }) {
  return (
    <View style={styles.goalLine}>
      <Ionicons
        name={done ? "checkmark-circle" : "ellipse-outline"}
        size={18}
        color={done ? palette.success : palette.muted}
      />
      <Text style={[type.body, done && { color: palette.ink }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  greetingText: { flex: 1, minWidth: 240, gap: 4 },
  fresh: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", gap: 8, marginTop: 4, flexWrap: "wrap" },
  goal: { flexDirection: "row", alignItems: "center", gap: 16, overflow: "hidden" },
  ringValue: { fontFamily: fonts.black, fontSize: 24, color: palette.ink },
  goalLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  kanaGlyph: { fontSize: 38, color: palette.ink, fontWeight: "700", width: 48, textAlign: "center" },
  due: { flexDirection: "row", alignItems: "center", gap: 12 },
  dueValue: { fontFamily: fonts.black, fontSize: 40, color: palette.ink },
  tiles: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  tileValue: { fontFamily: fonts.black, fontSize: 24, color: palette.ink },
  stack: { gap: 16 },
  hero: { borderRadius: radius.panel, padding: 18, gap: 16, overflow: "hidden", ...shadows.lift },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroLine: { fontFamily: fonts.medium, fontSize: 15, color: palette.ink, opacity: 0.8 },
  heroButton: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingVertical: 14, borderWidth: 0 },
  heroButtonText: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: "#FFFFFF" },
  compact: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12 },
  compactRing: { fontFamily: fonts.black, fontSize: 15, color: palette.ink },
  mini: { flex: 1, alignItems: "center", gap: 2 },
  miniValue: { fontFamily: fonts.black, fontSize: 18, color: palette.ink },
  miniLabel: { fontFamily: fonts.medium, fontSize: 11, color: palette.muted },
  exploreHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: 8,
    marginTop: 6,
  },
  greetingLine: { flexDirection: "row", flexWrap: "wrap" },
});
