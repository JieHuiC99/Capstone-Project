import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import type { Finding, LearnerMessage } from "@/lib/chat";
import { tap } from "@/lib/haptics";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { speakLearning } from "@/lib/speech";
import { grammarErrors, hasDetails, rulesOnly, styleHints, turnSummary } from "@/lib/turn-feedback";
import { fonts, palette } from "@/theme";

type Props = {
  message: LearnerMessage;
  /** The newest learner message opens with its details; older ones stay collapsed. */
  latest: boolean;
  /** Extra content at the end of the open card (the "Say it again" panel of a spoken turn). */
  children?: ReactNode;
};

/**
 * Feedback on one learner turn (FR-CHAT-02, FR-CHAT-09, FR-FSRS-06): one summary line that
 * opens into grammar fixes, a more natural wording, the learner's own level words and the
 * mistake cards made from the message. Collapsed by default except on the newest message,
 * so a long conversation stays readable (progressive disclosure).
 */
export function TurnFeedback({ message, latest, children }: Props) {
  const errors = grammarErrors(message);
  const hints = styleHints(message);
  const [open, setOpen] = useState(latest && (errors.length > 0 || Boolean(message.natural) || Boolean(children)));
  const detailed = hasDetails(message) || Boolean(children);
  const summary = turnSummary(message);
  const ok = errors.length === 0;

  function toggle() {
    tap("select");
    setOpen((o) => !o);
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Feedback: ${summary}`}
        accessibilityHint={detailed ? (open ? "Hides the details" : "Shows the details") : undefined}
        accessibilityState={{ expanded: open }}
        disabled={!detailed}
        onPress={toggle}
        hitSlop={6}
        style={styles.summary}
      >
        <Ionicons
          name={ok ? "checkmark-circle" : "alert-circle"}
          size={16}
          color={ok ? palette.turquoiseDeep : palette.danger}
        />
        <Text style={[styles.summaryText, !ok && styles.summaryTextFix]}>{summary}</Text>
        {detailed ? (
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={palette.muted} />
        ) : null}
      </Pressable>

      {open ? (
        <FadeUp style={styles.card}>
          {latest && errors.length ? (
            <Lotl emotion="encouraging" size="sm" say={LOTL_LINES.keepGoing} decorative style={styles.coach} />
          ) : null}
          {rulesOnly(message) ? (
            <View style={styles.note} accessibilityRole="text">
              <Ionicons name="information-circle-outline" size={15} color={palette.muted} />
              <Text style={styles.noteText}>
                Checked by the grammar rules only: the AI check was busy, so some mistakes may be missed.
              </Text>
            </View>
          ) : null}

          {[...errors, ...hints].map((finding, i) => (
            <FeedbackItem key={i} finding={finding} />
          ))}

          {message.natural ? (
            <Section icon="sparkles-outline" title="A more natural way">
              <View style={styles.naturalRow}>
                <Text style={styles.natural} selectable>
                  {message.natural}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Listen to the natural wording"
                  onPress={() => void speakLearning(message.natural ?? "")}
                  hitSlop={8}
                >
                  <Ionicons name="volume-high" size={18} color={palette.roseDeep} />
                </Pressable>
              </View>
              {message.natural_meaning ? <Text style={styles.meaning}>{message.natural_meaning}</Text> : null}
              <Text style={styles.small}>Suggested by the AI, so treat it as a tip.</Text>
            </Section>
          ) : null}

          {message.words?.length ? (
            <Section icon="book-outline" title="Words you used">
              <View style={styles.chips}>
                {message.words.map((w) => (
                  <View
                    key={w.surface}
                    style={[styles.wordChip, w.stretch && styles.stretchChip]}
                    accessibilityLabel={`${w.surface}, ${w.label}${w.stretch ? ", above your level, well done" : ""}`}
                  >
                    {w.stretch ? <Ionicons name="star" size={12} color={palette.warn} /> : null}
                    <Text style={styles.wordText}>{w.surface}</Text>
                    <Text style={styles.wordLevel}>{w.label}</Text>
                  </View>
                ))}
              </View>
              {message.words.some((w) => w.stretch) ? (
                <Text style={styles.small}>Starred words are above your level: nice stretch.</Text>
              ) : null}
            </Section>
          ) : null}

          {message.mistake_cards ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${message.mistake_cards} review card added from this mistake. Opens your mistake cards.`}
              onPress={() => router.push({ pathname: "/cards", params: { tag: "mistake" } })}
              style={styles.cardsChip}
            >
              <Ionicons name="albums" size={16} color={palette.turquoiseDeep} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardsTitle}>
                  {message.mistake_cards === 1 ? "1 review card added" : `${message.mistake_cards} review cards added`}
                </Text>
                <Text style={styles.small}>
                  A "Fix the sentence" card, so FSRS brings this fix back just before you would forget it.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={palette.turquoiseDeep} />
            </Pressable>
          ) : null}
          {children}
        </FadeUp>
      ) : null}
    </View>
  );
}

function Section({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Ionicons name={icon as never} size={14} color={palette.roseDeep} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export function FeedbackItem({ finding }: { finding: Finding }) {
  const label =
    finding.severity === "hint" ? "Style tip" : finding.source === "llm" ? "AI suggestion" : "Grammar";
  return (
    <View style={[styles.finding, finding.severity === "hint" && styles.findingHint]}>
      <Text style={[styles.findingLabel, finding.source === "llm" && styles.findingLabelAi]}>{label}</Text>
      {finding.severity === "error" ? (
        <Text style={styles.findingFix}>
          <Text style={styles.strike}>{finding.span}</Text> → {finding.fix}
        </Text>
      ) : null}
      {finding.severity === "error" && finding.meaning ? <Text style={styles.meaning}>“{finding.meaning}”</Text> : null}
      {finding.explain ? <Text style={styles.findingExplain}>{finding.explain}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { maxWidth: "88%", alignItems: "flex-end", gap: 6 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: palette.line,
  },
  summaryText: { fontSize: 13, color: palette.turquoiseDeep, fontFamily: fonts.semibold, flexShrink: 1 },
  summaryTextFix: { color: palette.ink },
  card: {
    alignSelf: "stretch",
    backgroundColor: palette.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 12,
    gap: 10,
  },
  coach: { alignSelf: "flex-end" },
  note: { flexDirection: "row", gap: 6, alignItems: "flex-start" },
  noteText: { flex: 1, fontSize: 13, color: palette.muted, fontFamily: fonts.medium },
  section: { gap: 6 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 5 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: fonts.black,
    letterSpacing: 0.8,
    color: palette.roseDeep,
    textTransform: "uppercase",
  },
  meaning: { fontSize: 14, lineHeight: 20, color: palette.turquoiseDeep, fontFamily: fonts.medium },
  naturalRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  natural: { flex: 1, fontSize: 16, lineHeight: 23, color: palette.ink, fontFamily: fonts.semibold },
  small: { fontSize: 12, color: palette.muted, fontFamily: fonts.medium },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wordChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.turquoiseSoft,
  },
  stretchChip: { backgroundColor: palette.sunSoft },
  wordText: { fontSize: 14, color: palette.ink, fontFamily: fonts.semibold },
  wordLevel: { fontSize: 11, color: palette.muted, fontFamily: fonts.bold },
  cardsChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: palette.turquoiseSoft,
  },
  cardsTitle: { fontSize: 14, color: palette.turquoiseDeep, fontFamily: fonts.bold },
  finding: {
    backgroundColor: palette.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.line,
    borderLeftWidth: 4,
    borderLeftColor: palette.danger,
    padding: 10,
    gap: 2,
  },
  findingHint: { borderLeftColor: palette.sun },
  findingLabel: {
    fontSize: 11,
    fontFamily: fonts.black,
    letterSpacing: 0.8,
    color: palette.danger,
    textTransform: "uppercase",
  },
  findingLabelAi: { color: palette.muted },
  findingFix: { fontSize: 15, color: palette.ink },
  strike: { textDecorationLine: "line-through", color: palette.muted },
  findingExplain: { fontSize: 13, color: palette.muted },
});
