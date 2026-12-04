import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Chip, Eyebrow, PressCard, Screen } from "@/components/ui";
import { listCards, type CustomMode } from "@/lib/anki";
import { fonts, palette, type } from "@/theme";

const MODES: { mode: CustomMode; title: string; body: string; days?: boolean }[] = [
  { mode: "ahead", title: "Review ahead", body: "Study cards due in the next few days, e.g. before a trip or an exam.", days: true },
  { mode: "forgotten", title: "Practise forgotten cards", body: "Cards you rated Again recently, one more time.", days: true },
  { mode: "new", title: "More new cards today", body: "Go beyond today's new-card limit." },
];

/** FR-FSRS-11: Anki-style custom study. Reviews still update FSRS normally. */
export default function CustomStudyScreen() {
  const [days, setDays] = useState(3);
  const [tags, setTags] = useState<string[]>([]);
  useEffect(() => {
    listCards()
      .then((page) => setTags(page.tags.filter((t) => t !== "leech")))
      .catch(() => setTags([]));
  }, []);
  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Custom study</Eyebrow>
        <Text style={type.h1}>Study outside the schedule</Text>
        <Body>
          FSRS takes early reviews into account: a word remembered before it was due gains a little less
          stability, so reviewing ahead is safe.
        </Body>
      </FadeUp>
      <View style={styles.days}>
        <Text style={styles.label}>Days:</Text>
        {[1, 3, 7, 14].map((d) => (
          <Chip key={d} label={`${d}`} selected={days === d} onPress={() => setDays(d)} />
        ))}
      </View>
      {MODES.map((m, i) => (
        <FadeUp key={m.mode} index={i + 1}>
          <PressCard
            onPress={() =>
              router.push(
                `/review?custom=${m.mode}${m.days ? `&days=${days}` : ""}${m.mode === "tag" ? "&tag=leech" : ""}` as Href,
              )
            }
            accessibilityLabel={m.title}
          >
            <Text style={styles.title}>{m.title}</Text>
            <Text style={type.micro}>
              {m.body}
              {m.days ? ` (${days} day${days === 1 ? "" : "s"})` : ""}
            </Text>
          </PressCard>
        </FadeUp>
      ))}
      {tags.length ? (
        <FadeUp index={MODES.length + 1} style={{ gap: 8 }}>
          <Text style={styles.title}>Cram one deck</Text>
          <View style={styles.days}>
            {tags.map((tag) => (
              <Chip
                key={tag}
                label={tag === "mistake" ? "My mistakes" : tag.replace(/^import:/, "")}
                onPress={() => router.push(`/review?custom=tag&tag=${encodeURIComponent(tag)}` as Href)}
              />
            ))}
          </View>
        </FadeUp>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  label: { fontFamily: fonts.semibold, color: palette.ink },
  title: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
});
