import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/motion";
import { Grid, type IconName } from "@/components/ui";
import type { Features } from "@/lib/features";
import { fonts, palette, radius, shadows } from "@/theme";

export type FeatureTile = {
  key: string;
  title: string;
  line: string;
  icon: IconName;
  href: Href;
  colors: readonly [string, string];
  badge?: "New" | "AI" | "3D" | "Live";
  /** Only shown when the server offers it (GET /api/features/). */
  needs?: "ar" | "live_rooms";
};

/** The headline features, each with a one-line promise (Home "Explore Lotl"). */
export const EXPLORE: FeatureTile[] = [
  {
    key: "ar",
    title: "Camera AR",
    line: "Point your camera at things and learn their names.",
    icon: "scan",
    href: "/ar",
    colors: ["#2EC4B6", "#7FE0D6"],
    badge: "New",
    needs: "ar",
  },
  {
    key: "cafe",
    title: "Lotl's 3D café",
    line: "Walk up to the counter and order in your new language.",
    icon: "cafe",
    href: "/roleplay?start=cafe" as Href,
    colors: ["#F28C6B", "#FFC857"],
    badge: "3D",
  },
  {
    key: "chat",
    title: "Talk with Lotl",
    line: "Chat or speak at your level, with gentle grammar tips.",
    icon: "chatbubbles",
    href: "/chat",
    colors: ["#B83A62", "#E86A92"],
    badge: "AI",
  },
  {
    key: "live",
    title: "Live rooms",
    line: "Practise with a partner while Lotl offers hints.",
    icon: "people",
    href: "/live" as Href,
    colors: ["#7C5CBF", "#B49AE8"],
    badge: "Live",
    needs: "live_rooms",
  },
  {
    key: "speak",
    title: "Speaking practice",
    line: "Read a sentence aloud and see which sounds to fix.",
    icon: "mic",
    href: "/practice",
    colors: ["#0E7C72", "#2EC4B6"],
  },
  {
    key: "exam",
    title: "Mock test",
    line: "A timed paper scored like the real exam.",
    icon: "document-text",
    href: "/cert",
    colors: ["#9E2F55", "#C9466F"],
  },
];

export function visibleTiles(tiles: FeatureTile[], features: Features): FeatureTile[] {
  return tiles.filter((t) => !t.needs || features[t.needs]);
}

/** A colourful tile grid; tiles lift on hover (web) and squish on press. */
export function FeatureTiles({ tiles, columns }: { tiles: FeatureTile[]; columns: number }) {
  return (
    <Grid columns={columns} gap={14}>
      {tiles.map((tile) => (
        <PressableScale
          key={tile.key}
          accessibilityRole="button"
          accessibilityLabel={`${tile.title}. ${tile.line}`}
          onPress={() => router.push(tile.href)}
          style={styles.tile}
        >
          <LinearGradient colors={tile.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.art}>
            <Ionicons name={tile.icon} size={34} color="#FFFFFF" />
            {tile.badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{tile.badge}</Text>
              </View>
            ) : null}
          </LinearGradient>
          <View style={styles.body}>
            <Text style={styles.title}>{tile.title}</Text>
            <Text style={styles.line}>{tile.line}</Text>
          </View>
          <View style={styles.go}>
            <Text style={styles.goText}>Open</Text>
            <Ionicons name="arrow-forward" size={14} color={palette.roseDeep} />
          </View>
        </PressableScale>
      ))}
    </Grid>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: palette.paper,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: palette.line,
    overflow: "hidden",
    ...shadows.card,
  },
  art: { height: 96, alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 10,
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: palette.ink },
  body: { paddingHorizontal: 14, paddingTop: 12, gap: 4, flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  line: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.muted },
  go: { flexDirection: "row", alignItems: "center", gap: 4, padding: 14, paddingTop: 10 },
  goText: { fontFamily: fonts.bold, fontSize: 13, color: palette.roseDeep },
});
