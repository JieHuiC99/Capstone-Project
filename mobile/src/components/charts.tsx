import { scaleBand, scaleLinear } from "d3-scale";
import { line } from "d3-shape";
import { useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";

import { colors } from "@/components/ui";

const HEIGHT = 160;
const PAD = { top: 12, right: 8, bottom: 22, left: 28 };

function useWidth() {
  const [width, setWidth] = useState(0);
  return { width, onLayout: (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width) };
}

/** Daily review counts; the part rated Again is drawn in a darker shade (FR-DASH-01). */
export function ReviewsBarChart({ data }: { data: { date: string; count: number; again: number }[] }) {
  const { width, onLayout } = useWidth();
  const max = Math.max(1, ...data.map((d) => d.count));
  const x = scaleBand<string>()
    .domain(data.map((d) => d.date))
    .range([PAD.left, Math.max(PAD.left + 1, width - PAD.right)])
    .padding(0.2);
  const y = scaleLinear().domain([0, max]).nice().range([HEIGHT - PAD.bottom, PAD.top]);
  const ticks = y.ticks(3);
  const first = data[0]?.date.slice(5);
  const last = data[data.length - 1]?.date.slice(5);

  return (
    <View onLayout={onLayout} accessibilityLabel="Reviews per day chart">
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {ticks.map((t) => (
            <G key={t}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={PAD.left - 6} y={y(t) + 4} fontSize={10} fill={colors.muted} textAnchor="end">
                {t}
              </SvgText>
            </G>
          ))}
          {data.map((d) => (
            <G key={d.date}>
              <Rect x={x(d.date)} y={y(d.count)} width={x.bandwidth()} height={y(0) - y(d.count)} fill={colors.primary} rx={2} />
              {d.again > 0 ? (
                <Rect x={x(d.date)} y={y(d.again)} width={x.bandwidth()} height={y(0) - y(d.again)} fill={colors.danger} rx={2} />
              ) : null}
            </G>
          ))}
          <SvgText x={PAD.left} y={HEIGHT - 6} fontSize={10} fill={colors.muted}>
            {first}
          </SvgText>
          <SvgText x={width - PAD.right} y={HEIGHT - 6} fontSize={10} fill={colors.muted} textAnchor="end">
            {last}
          </SvgText>
        </Svg>
      ) : null}
      <View style={styles.legend}>
        <LegendDot color={colors.primary} label="Reviews" />
        <LegendDot color={colors.danger} label="Rated Again" />
      </View>
    </View>
  );
}

/** Mock-test scores over time, as a percentage of the maximum. */
export function ScoreLineChart({ points }: { points: { date: string; percent: number }[] }) {
  const { width, onLayout } = useWidth();
  const x = scaleLinear()
    .domain([0, Math.max(1, points.length - 1)])
    .range([PAD.left, Math.max(PAD.left + 1, width - PAD.right)]);
  const y = scaleLinear().domain([0, 100]).range([HEIGHT - PAD.bottom, PAD.top]);
  const path = line<{ percent: number }>()
    .x((_, i) => x(i))
    .y((p) => y(p.percent))(points);

  return (
    <View onLayout={onLayout} accessibilityLabel="Mock test scores chart">
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {[0, 50, 100].map((t) => (
            <G key={t}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={PAD.left - 6} y={y(t) + 4} fontSize={10} fill={colors.muted} textAnchor="end">
                {t}%
              </SvgText>
            </G>
          ))}
          {path ? <Path d={path} stroke={colors.primary} strokeWidth={2} fill="none" /> : null}
          {points.map((p, i) => (
            <Circle key={i} cx={x(i)} cy={y(p.percent)} r={3.5} fill={colors.primary} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/** Cards by FSRS state as one horizontal bar. */
export function StateBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = Math.max(1, parts.reduce((sum, p) => sum + p.value, 0));
  return (
    <View style={styles.stateWrap}>
      <View style={styles.stateBar}>
        {parts.map((p) =>
          p.value > 0 ? (
            <View key={p.label} style={{ flex: p.value / total, backgroundColor: p.color }} />
          ) : null,
        )}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <LegendDot key={p.label} color={p.color} label={`${p.label} ${p.value}`} />
        ))}
      </View>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: colors.muted },
  stateWrap: { gap: 6 },
  stateBar: { flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", backgroundColor: colors.border },
});

/**
 * FR-FSRS-09: predicted chance of recalling one card over the coming days if it is not reviewed
 * (py-fsrs retrievability), with the learner's target retention as a dashed line.
 */
export function ForgettingCurve({ points, target }: { points: { day: number; recall: number }[]; target: number }) {
  const { width, onLayout } = useWidth();
  const lastDay = points.at(-1)?.day ?? 1;
  const x = scaleLinear()
    .domain([0, Math.max(1, lastDay)])
    .range([PAD.left, Math.max(PAD.left + 1, width - PAD.right)]);
  const y = scaleLinear().domain([0, 1]).range([HEIGHT - PAD.bottom, PAD.top]);
  const path = line<{ day: number; recall: number }>()
    .x((p) => x(p.day))
    .y((p) => y(p.recall))(points);
  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityLabel={`Forgetting curve: ${Math.round((points[0]?.recall ?? 0) * 100)}% now, ${Math.round((points.at(-1)?.recall ?? 0) * 100)}% after ${lastDay} days without review`}
    >
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {[0, 0.5, 1].map((t) => (
            <G key={t}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={PAD.left - 6} y={y(t) + 4} fontSize={10} fill={colors.muted} textAnchor="end">
                {Math.round(t * 100)}%
              </SvgText>
            </G>
          ))}
          <Line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(target)}
            y2={y(target)}
            stroke={colors.accent}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          {path ? <Path d={path} stroke={colors.primary} strokeWidth={2.5} fill="none" /> : null}
          <SvgText x={width - PAD.right} y={HEIGHT - 4} fontSize={10} fill={colors.muted} textAnchor="end">
            {lastDay} days
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}
