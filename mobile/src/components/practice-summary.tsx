import type { PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CountUp, ProgressRing } from "@/components/motion";
import { Card } from "@/components/ui";
import { toneFor } from "@/lib/practice-summary";
import { fonts, palette, type } from "@/theme";

const RING = { great: palette.turquoise, good: palette.rose, low: palette.danger } as const;

/**
 * The result of a practice round (Phase 6): the score in a ring, a headline and one line of
 * detail, with room for the words or sentences under it. Shared by Shadowing and Listening so
 * their results read the same.
 */
export function PracticeSummary({
  score,
  title,
  detail,
  children,
  testID,
}: PropsWithChildren<{ score: number; title: string; detail?: string; testID?: string }>) {
  return (
    <View testID={testID}>
      <Card stamp style={styles.card}>
        <View style={styles.top}>
          <View accessible accessibilityLabel={`Score ${score} out of 100`}>
            <ProgressRing value={score / 100} size={96} stroke={11} color={RING[toneFor(score)]}>
              <CountUp value={score} style={styles.score} />
            </ProgressRing>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title}>{title}</Text>
            {detail ? <Text style={type.body}>{detail}</Text> : null}
          </View>
        </View>
        {children}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 16 },
  score: { fontFamily: fonts.black, fontSize: 28, color: palette.ink },
  title: { fontFamily: fonts.black, fontSize: 20, color: palette.ink },
});
