import { useMemo, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { G, Rect, Text as SvgText } from "react-native-svg";

import { heatLevel, type Heatmap } from "@/lib/deck-tools";
import { fonts, palette, type } from "@/theme";

const SHADES = [palette.line, palette.lotlCream, palette.blush, palette.lotlCoral, palette.rose];
const GAP = 4;
const LABEL_H = 18;
const MIN_CELL = 10; // a readable square, so a phone shows the last 5 months or so
const MAX_CELL = 22; // a laptop shows the whole year, each day a big square
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * FR-DASH-04: a year of study as week columns (Mon..Sun rows), like a review heatmap.
 * Darker = more reviews that day. Tap a square for its count; screen readers get a summary.
 */
export function ReviewHeatmap({ data }: { data: Heatmap }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<{ date: string; count: number } | null>(null);

  // Pad the start so the first column begins on a Monday.
  const weeks = useMemo(() => {
    if (!data.days.length) return [] as ({ date: string; count: number } | null)[][];
    const first = new Date(`${data.days[0].date}T12:00:00`);
    const lead = (first.getDay() + 6) % 7;
    const cells: ({ date: string; count: number } | null)[] = [...Array(lead).fill(null), ...data.days];
    const out = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [data.days]);

  // On a narrow phone a whole year does not fit at a readable size: show the most recent weeks
  // that do, so today is never cut off at the right edge.
  const fits = width ? Math.max(1, Math.floor((width + GAP) / (MIN_CELL + GAP))) : 0;
  const shown = fits && weeks.length > fits ? weeks.slice(-fits) : weeks;
  const cell = width ? Math.min(MAX_CELL, (width - GAP * (shown.length - 1)) / Math.max(shown.length, 1)) : 0;
  const height = LABEL_H + 7 * (cell + GAP);

  return (
    <View style={{ gap: 8 }}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={`Review calendar: ${data.total_reviews} reviews on ${data.active_days} days in the last ${data.days.length} days. Current streak ${data.current_streak} days, longest ${data.longest_streak}.`}
      >
        {cell > 0 ? (
          <Svg width={width} height={height}>
            {shown.map((week, w) => {
              const firstDay = week.find(Boolean);
              // A label too close to the right edge would be cut off, so it is left out.
              const isMonthStart =
                firstDay && Number(firstDay.date.slice(8, 10)) <= 7 && w * (cell + GAP) + 18 <= width;
              return (
                <G key={w}>
                  {isMonthStart ? (
                    <SvgText x={w * (cell + GAP)} y={13} fontSize={11} fill={palette.muted}>
                      {MONTHS[Number(firstDay!.date.slice(5, 7)) - 1]}
                    </SvgText>
                  ) : null}
                  {week.map((day, d) =>
                    day ? (
                      <Rect
                        key={day.date}
                        x={w * (cell + GAP)}
                        y={LABEL_H + d * (cell + GAP)}
                        width={cell}
                        height={cell}
                        rx={3}
                        fill={SHADES[heatLevel(day.count, data.max_per_day)]}
                        stroke={picked?.date === day.date ? palette.ink : "none"}
                        onPress={() => setPicked(day)}
                      />
                    ) : null,
                  )}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      {shown.length < weeks.length ? (
        <Text style={type.micro}>Showing the last {shown.length} weeks; a wider screen shows the whole year.</Text>
      ) : null}
      <View style={styles.legendRow}>
        <Text style={type.micro}>
          {picked ? `${picked.date}: ${picked.count} review${picked.count === 1 ? "" : "s"}` : "Tap a day"}
        </Text>
        <View style={styles.legend}>
          <Text style={type.micro}>Less</Text>
          {SHADES.map((c) => (
            <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
          ))}
          <Text style={type.micro}>More</Text>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat label="Current streak" value={`${data.current_streak} d`} />
        <Stat label="Longest streak" value={`${data.longest_streak} d`} />
        <Stat label="Days studied" value={`${data.active_days}`} />
        <Stat label="Reviews" value={`${data.total_reviews}`} />
      </View>
    </View>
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
  legendRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 },
  legend: { flexDirection: "row", alignItems: "center", gap: 3 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  stats: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  stat: { alignItems: "center", minWidth: 64 },
  statValue: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
});
