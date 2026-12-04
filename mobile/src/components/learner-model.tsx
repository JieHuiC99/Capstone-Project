import { useEffect, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Line, Polygon, Text as SvgText } from "react-native-svg";

import { GrowIn } from "@/components/motion";
import type { LearnerModel, SkillName } from "@/lib/learner-model";
import { fonts, palette, type } from "@/theme";

const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);

const BAR_AREA = 110;

const SKILL_LABEL: Record<SkillName, string> = {
  vocabulary: "Vocabulary",
  grammar: "Grammar",
  listening: "Listening",
  speaking: "Speaking",
  alphabet: "Alphabet",
};

/** Next 7 days: how many cards fall due (FSRS: about to be forgotten). Bars grow in. */
export function ForecastBars({ forecast }: { forecast: LearnerModel["forecast"] }) {
  const max = Math.max(1, ...forecast.map((d) => d.due));
  return (
    <View style={styles.bars} accessibilityLabel={`Cards due over the next 7 days: ${forecast.map((d) => d.due).join(", ")}`}>
      {forecast.map((d, i) => {
        const day = new Date(`${d.date}T12:00:00`);
        const label = i === 0 ? "Today" : day.toLocaleDateString(undefined, { weekday: "short" });
        return (
          <View key={d.date} style={styles.barCol}>
            <Text style={styles.barValue}>{d.due}</Text>
            <View style={styles.barTrack}>
              <GrowIn delay={i * 60}>
                <View
                  style={{
                    height: Math.max(d.due ? 4 : 0, Math.round((BAR_AREA * d.due) / max)),
                    backgroundColor: i === 0 ? palette.rose : palette.blush,
                    borderRadius: 8,
                  }}
                />
              </GrowIn>
            </View>
            <Text style={styles.barLabel}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Five skills on a radar (0-100). Skills without enough data sit at 0 and say so. */
export function SkillsRadar({ skills }: { skills: LearnerModel["skills"] }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const grow = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    grow.value = reduced ? 1 : withTiming(1, { duration: 900 });
  }, [reduced, grow]);

  const names = Object.keys(SKILL_LABEL) as SkillName[];
  const size = Math.min(width, 300);
  const c = size / 2;
  const r = c - 34;
  const point = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / names.length;
    return [c + r * v * Math.cos(a), c + r * v * Math.sin(a)];
  };
  const values = names.map((n) => (skills[n].value ?? 0) / 100);
  const animatedProps = useAnimatedProps(() => ({
    points: values
      .map((v, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / values.length;
        return `${c + r * v * grow.value * Math.cos(a)},${c + r * v * grow.value * Math.sin(a)}`;
      })
      .join(" "),
  }));

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ gap: 10 }}>
      {size > 0 ? (
        <View style={{ alignItems: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={size} height={size}>
            {[0.25, 0.5, 0.75, 1].map((ring) => (
              <Polygon
                key={ring}
                points={names.map((_, i) => point(i, ring).join(",")).join(" ")}
                fill="none"
                stroke={palette.line}
                strokeWidth={1}
              />
            ))}
            {names.map((n, i) => {
              const [x, y] = point(i, 1);
              return <Line key={n} x1={c} y1={c} x2={x} y2={y} stroke={palette.line} strokeWidth={1} />;
            })}
            <AnimatedPolygon
              animatedProps={animatedProps}
              fill={palette.rose}
              fillOpacity={0.22}
              stroke={palette.rose}
              strokeWidth={2.5}
            />
            {names.map((n, i) => {
              const [x, y] = point(i, values[i] || 0);
              return skills[n].value === null ? null : <Circle key={n} cx={x} cy={y} r={4} fill={palette.rose} />;
            })}
            {names.map((n, i) => {
              const [lx, ly] = point(i, 1.2);
              // Keep a side label inside the chart: a narrow card would cut "Listening" in half.
              const half = SKILL_LABEL[n].length * 3.2 + 2;
              const x = Math.min(Math.max(lx, half), size - half);
              return (
                <SvgText key={`l-${n}`} x={x} y={ly + 4} fontSize={11} fill={palette.muted} textAnchor="middle">
                  {SKILL_LABEL[n]}
                </SvgText>
              );
            })}
          </Svg>
        </View>
      ) : null}
      {names.map((n) => (
        <View key={n} style={styles.skillRow} accessible accessibilityLabel={`${SKILL_LABEL[n]}: ${skills[n].value ?? "not enough data"}`}>
          <Text style={styles.skillName}>{SKILL_LABEL[n]}</Text>
          <Text style={styles.skillValue}>
            {skills[n].value === null ? "not enough data" : `${skills[n].value} · n=${skills[n].n}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  barCol: { flex: 1, alignItems: "center", gap: 4 },
  barTrack: {
    height: BAR_AREA,
    width: "70%",
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: palette.roseSoft,
  },
  barValue: { fontFamily: fonts.bold, fontSize: 12, color: palette.ink },
  barLabel: { ...type.micro, fontSize: 11 },
  skillRow: { flexDirection: "row", justifyContent: "space-between" },
  skillName: { fontFamily: fonts.semibold, fontSize: 14, color: palette.ink },
  skillValue: { ...type.micro, fontSize: 13 },
});
