import { Canvas } from "@react-three/fiber";
import { Component, useCallback, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { colors } from "@/components/ui";
import { fonts } from "@/theme";

import { CafeScene } from "./cafe";
import { cafeWords, type CafeProgress, type WorldObject } from "./cafe-state";

/** Catches a canvas or GL failure and tells the screen to fall back to the 2D roleplay. */
class SceneBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Props = CafeProgress & {
  slug: string;
  onError: (error: unknown) => void;
};

/** The 3D café above a café roleplay: the scene, plus the word for a tapped object. */
export function CafeWorld({ slug, onError, ...progress }: Props) {
  const reduceMotion = useReducedMotion();
  const [tapped, setTapped] = useState<WorldObject | null>(null);
  const mountedAt = useRef(performance.now());
  const words = cafeWords(slug);

  const onFirstFrame = useCallback(() => {
    console.log(`[cafe] first frame after ${Math.round(performance.now() - mountedAt.current)} ms`);
  }, []);

  return (
    <View style={styles.root} testID="cafe-world">
      <SceneBoundary onError={onError}>
        <Canvas
          style={styles.canvas}
          camera={{ fov: 40, near: 0.1, far: 60, position: [7, 7.5, 9] }}
          onPointerMissed={() => setTapped(null)}
        >
          <CafeScene
            {...progress}
            words={words}
            staticScene={Boolean(reduceMotion)}
            onFirstFrame={onFirstFrame}
            onTapObject={setTapped}
          />
        </Canvas>
      </SceneBoundary>

      {tapped ? (
        <Pressable
          style={styles.word}
          onPress={() => setTapped(null)}
          accessibilityRole="button"
          accessibilityLabel={`${tapped.expression}, ${tapped.meaning}. Tap to close.`}
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.expression}>{tapped.expression}</Text>
          {tapped.reading && tapped.reading !== tapped.expression ? (
            <Text style={styles.reading}>{tapped.reading}</Text>
          ) : null}
          <Text style={styles.meaning}>{tapped.meaning}</Text>
        </Pressable>
      ) : (
        <Text style={styles.caption} pointerEvents="none">
          {progress.completed ? "Tap the cup, the cake or the menu" : "Tap the menu or the cake"}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 240, backgroundColor: "#FFE9EF" },
  canvas: { flex: 1 },
  caption: {
    position: "absolute",
    top: 8,
    alignSelf: "center",
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.muted,
    backgroundColor: "rgba(255,255,255,0.8)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    overflow: "hidden",
  },
  word: {
    position: "absolute",
    top: 8,
    alignSelf: "center",
    minWidth: 160,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: "center",
  },
  expression: { fontSize: 28, fontFamily: fonts.black, color: colors.text },
  reading: { fontSize: 14, color: colors.text },
  meaning: { fontSize: 14, color: colors.muted },
});
