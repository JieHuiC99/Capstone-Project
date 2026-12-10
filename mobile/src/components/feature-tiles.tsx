import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { PressableScale } from "@/components/motion";
import { Grid, type IconName } from "@/components/ui";
import type { Features } from "@/lib/features";
import { offers } from "@/lib/offers";
import { tap } from "@/lib/haptics";
import { fonts, palette, radius, shadows } from "@/theme";

export type FeatureTile = {
  key: string;
  title: string;
  line: string;
  icon: IconName;
  href: Href;
  colors: readonly [string, string];
  badge?: "AI" | "3D" | "Live";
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
    needs: "ar",
  },
  {
    key: "cafe",
    title: "Lotl Street & café",
    line: "Read the shop signs, ask the way, then walk into the café to order.",
    icon: "cafe",
    href: "/street" as Href,
    colors: ["#F28C6B", "#FFC857"],
    badge: "3D",
  },
  {
    key: "chat",
    title: "Talk with Lotl",
    line: "Speak or type at your level, with subtitles and gentle grammar tips.",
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
    key: "read",
    title: "Read & mine",
    line: "Graded stories: tap a new word to make it a card.",
    icon: "book",
    href: "/read",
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
  return tiles.filter((t) => !t.needs || offers(features, t.needs));
}

function Tile({ tile, style }: { tile: FeatureTile; style?: object }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${tile.title}. ${tile.line}`}
      onPress={() => {
        tap("light");
        router.push(tile.href);
      }}
      style={[styles.tile, style]}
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
  );
}

const CAROUSEL_GAP = 12;

/**
 * Feature tiles: a grid on laptops (tiles lift on hover), a swipeable carousel on phones where
 * the next tile peeks in to show there is more (4 Dec phone layout).
 */
export function FeatureTiles({
  tiles,
  columns,
  layout = "grid",
}: {
  tiles: FeatureTile[];
  columns: number;
  layout?: "grid" | "carousel";
}) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  if (layout === "carousel") {
    const tileWidth = Math.min(Math.round(width * 0.72), 320);
    const step = tileWidth + CAROUSEL_GAP;
    return (
      <View style={{ gap: 10 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate="fast"
          contentContainerStyle={styles.carousel}
          style={styles.carouselBleed}
          scrollEventThrottle={32}
          onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / step))}
          accessibilityLabel="Explore Lotl features, swipe for more"
        >
          {tiles.map((tile) => (
            <Tile key={tile.key} tile={tile} style={{ width: tileWidth, flexGrow: 0, flexShrink: 0, flexBasis: "auto" }} />
          ))}
        </ScrollView>
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {tiles.map((tile, i) => (
            <View key={tile.key} style={[styles.dot, i === Math.min(page, tiles.length - 1) && styles.dotActive]} />
          ))}
        </View>
      </View>
    );
  }
  return (
    <Grid columns={columns} gap={14}>
      {tiles.map((tile) => (
        <Tile key={tile.key} tile={tile} />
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
  carousel: { gap: CAROUSEL_GAP, paddingHorizontal: 20, paddingVertical: 6 },
  carouselBleed: { marginHorizontal: -20 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.line },
  dotActive: { width: 18, backgroundColor: palette.rose },
  goText: { fontFamily: fonts.bold, fontSize: 13, color: palette.roseDeep },
});
