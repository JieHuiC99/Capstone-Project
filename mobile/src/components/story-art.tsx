import { memo } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, Rect, Stop } from "react-native-svg";

import { palette, radius } from "@/theme";

import { HORIZON, MOTIFS, SCENES, SCENE_SIZE, type Shape, type Token } from "./story-art-data";

export { ART_KEYS } from "./story-art-data";

const COLORS: Record<Exclude<Token, "item">, string> = {
  ink: palette.ink,
  inkSoft: palette.inkSoft,
  outline: palette.lotlOutline,
  pink: palette.lotlPink,
  cream: palette.lotlCream,
  coral: palette.lotlCoral,
  rose: palette.rose,
  roseSoft: palette.roseSoft,
  teal: palette.turquoise,
  tealSoft: palette.turquoiseSoft,
  tealLight: palette.turquoiseLight,
  tealDeep: palette.turquoiseDeep,
  sun: palette.sun,
  sunSoft: palette.sunSoft,
  amber: palette.amber,
  white: palette.paper,
  wash: palette.wash,
  none: "none",
};

const colour = (token: Token, item: Token | undefined) => (token === "item" ? COLORS[item && item !== "item" ? item : "rose"] : COLORS[token]);

/** True when a story's `art` key has a picture (every story in texts.json must; see the tests). */
export const hasStoryArt = (art: string | undefined): art is string => Boolean(art && SCENES[art]);

function Piece({ shape, item }: { shape: Shape; item: Token | undefined }) {
  const paint = {
    fill: colour(shape.f, item),
    ...(shape.s
      ? { stroke: colour(shape.s, item), strokeWidth: shape.sw, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
      : null),
  };
  switch (shape.k) {
    case "c":
      return <Circle cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} />;
    case "e":
      return <Ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...paint} />;
    case "r":
      return <Rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} {...paint} />;
    case "p":
      return <Path d={shape.d} {...paint} />;
    case "g":
      return <Polygon points={shape.pts} {...paint} />;
  }
}

const WAVES =
  "M0 97 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0";

/**
 * The original picture for a story in Read & mine (Phase 6): a small scene of simple shapes in
 * the app's colours, drawn here in code (no image files). Shown on the library cards and at the
 * top of the story. Decorative: the story's title says what it is about.
 */
export const StoryArt = memo(function StoryArt({
  art,
  style,
  rounded = true,
  testID,
}: {
  art: string | undefined;
  style?: StyleProp<ViewStyle>;
  rounded?: boolean;
  testID?: string;
}) {
  const scene = art ? SCENES[art] : undefined;
  if (!scene) return null;
  const id = `story-sky-${art}`;
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.frame, rounded && { borderRadius: radius.field }, style]}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${SCENE_SIZE.width} ${SCENE_SIZE.height}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colour(scene.sky[0], undefined)} />
            <Stop offset="1" stopColor={colour(scene.sky[1], undefined)} />
          </LinearGradient>
        </Defs>
        <Rect width={SCENE_SIZE.width} height={SCENE_SIZE.height} fill={`url(#${id})`} />
        <Rect y={HORIZON} width={SCENE_SIZE.width} height={SCENE_SIZE.height - HORIZON} fill={colour(scene.ground, undefined)} />
        {scene.waves ? <Path d={WAVES} fill="none" stroke={COLORS.teal} strokeWidth={3} /> : null}
        {scene.items.map((it, i) => (
          <G key={i} transform={`translate(${it.x} ${it.y}) scale(${it.s})`}>
            {MOTIFS[it.m].map((shape, j) => (
              <Piece key={j} shape={shape} item={it.c} />
            ))}
          </G>
        ))}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { width: "100%", aspectRatio: SCENE_SIZE.width / SCENE_SIZE.height, overflow: "hidden", backgroundColor: palette.roseSoft },
});
