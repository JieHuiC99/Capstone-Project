import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { LanguageSwitcher } from "@/components/language-switcher";
import { LevelSwitcher } from "@/components/level-switcher";
import { HAS_HERO_3D, Hero3D } from "@/components/hero-3d";
import { Lotl } from "@/components/lotl";
import { BadgeMedal } from "@/components/badge-medal";
import { Confetti, FadeUp, FloatingBlob, ProgressRing } from "@/components/motion";
import { EXPLORE, FeatureTiles, visibleTiles } from "@/components/feature-tiles";
import { Card, Eyebrow, PageHeader, PressCard, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { useFeatures } from "@/lib/features";
import { hasSeenGuide } from "@/lib/guide";
import { cacheQueue, syncPending } from "@/lib/offline";
import { scheduleReviewReminder } from "@/lib/reminders";
import { getDueQueue } from "@/lib/reviews";
import { markBadgesSeen, newlyEarned, seenBadges, type Badge } from "@/lib/badges";
import { ALPHABET, GREETING } from "@/lib/languages";
import { cameBack, LOTL_LINES } from "@/lib/lotl-lines";
import { levelLabel } from "@/lib/profile";
import { getStats, goalProgress, homeFigures, readinessHelp, type Stats } from "@/lib/stats";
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
  const [readyHelp, setReadyHelp] = useState(false);
  const [showGuide, setShowGuide] = useState(false); // "New here?" until the guide has been opened
  const userId = profile?.user_id;

  useEffect(() => {
    void hasSeenGuide().then((seen) => setShowGuide(!seen));
  }, []);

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
  const today = stats?.today;
  const progress = today ? goalProgress(today) : 0;
  const away =
    !!stats &&
    cameBack(stats.reviews_per_day, stats.today.reviews, stats.reviews_per_day.at(-1)?.date ?? "", stats.cards.review + stats.cards.relearning > 0);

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

  // 15 Dec: "I did not know where to start": a way into the guide until it has been opened.
  const guide = showGuide ? (
    <FadeUp index={1}>
      <PressCard
        onPress={() => router.push("/guide" as Href)}
        tint={palette.turquoiseSoft}
        accessibilityLabel="Open the getting started guide"
        style={styles.row}
      >
        <Ionicons name="map-outline" size={30} color={palette.turquoiseDeep} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>New here? Start with the guide</Text>
          <Text style={type.body}>A two-minute tour: what to do first, and how each part helps you learn.</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={palette.ink} />
      </PressCard>
    </FadeUp>
  ) : null;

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

  // The hero, at every width: greeting, Lotl and the one main action (Fitts's law: big, low,
  // first). On a wide web window Lotl stands in front of the 3D globe (ADR-028).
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
          {wide && HAS_HERO_3D ? (
            <View style={styles.hero3d}>
              <Hero3D height={230} />
            </View>
          ) : (
            <Lotl emotion={today?.goal_met || fresh.length ? "excited" : away ? "sad" : "happy"} size={narrow ? "sm" : "md"} decorative />
          )}
        </View>
        <PressCard
          onPress={() => (hasDue ? router.push("/study" as Href) : router.push("/chat"))}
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

  // The daily goal ring and four figures that mean something from the first day (Phase 1.5):
  // a new learner sees 0-day streak, 0 of N words and today's cards rather than "Recall 0".
  // Recall moved to Progress, where it is explained (it needs at least 10 reviews).
  const figures = homeFigures(stats, dueCount);
  const compact = (
    <FadeUp index={1}>
      <Card style={styles.compactCard}>
        <View style={styles.compact}>
          <View accessible accessibilityLabel={`Today's goal: ${Math.round(progress * 100)}%${today?.goal_met ? ", met" : ""}`}>
            <ProgressRing value={progress} size={64} stroke={8} color={palette.rose} track={palette.roseSoft}>
              <Text style={styles.compactRing}>{Math.round(progress * 100)}%</Text>
            </ProgressRing>
          </View>
          <Mini label="Streak 🔥" value={figures.streak} />
          <Mini label="Words learned" value={figures.words} />
          <Mini label="Due today" value={figures.due} />
          <Pressable
            style={styles.mini}
            accessibilityRole="button"
            accessibilityLabel={`Exam readiness: ${figures.ready}. What is this?`}
            accessibilityState={{ expanded: readyHelp }}
            onPress={() => setReadyHelp((v) => !v)}
            onHoverIn={() => setReadyHelp(true)}
            onHoverOut={() => setReadyHelp(false)}
          >
            <Text style={styles.miniValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {figures.ready}
            </Text>
            <View style={styles.readyLabel}>
              <Text style={styles.miniLabel} numberOfLines={1}>
                Ready
              </Text>
              <Ionicons name="information-circle-outline" size={12} color={palette.muted} />
            </View>
          </Pressable>
        </View>
        {readyHelp ? (
          <Text style={styles.readyHelp} accessibilityLiveRegion="polite">
            {readinessHelp(profile.target_language, levelLabel(profile.level), stats)}
          </Text>
        ) : null}
      </Card>
    </FadeUp>
  );

  // One layout at every width (7 Dec feedback): the laptop shows the same hero and summary as
  // the phone. The language dropdown sits in the phone header here and in the laptop top bar.
  return (
    <Screen wide>
      <PageHeader
        right={
          <View style={{ flexDirection: "row", gap: 8 }}>
            <LanguageSwitcher />
            <LevelSwitcher />
          </View>
        }
      />
      {hero}
      {guide}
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

const styles = StyleSheet.create({
  hero3d: { width: 360, height: 230, marginVertical: -24 },
  wideTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  fresh: { flexDirection: "row", alignItems: "center", gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  kanaGlyph: { fontSize: 38, color: palette.ink, fontWeight: "700", width: 48, textAlign: "center" },
  hero: { borderRadius: radius.panel, padding: 18, gap: 16, overflow: "hidden", ...shadows.lift },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroLine: { fontFamily: fonts.medium, fontSize: 15, color: palette.ink, opacity: 0.8 },
  heroButton: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingVertical: 14, borderWidth: 0 },
  heroButtonText: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: "#FFFFFF" },
  compactCard: { paddingVertical: 12, gap: 8 },
  compact: { flexDirection: "row", alignItems: "center", gap: 6 },
  readyLabel: { flexDirection: "row", alignItems: "center", gap: 2 },
  readyHelp: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.ink },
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
