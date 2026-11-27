import { Canvas } from "@react-three/fiber";
import { Stack } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { colors } from "@/components/ui";
import { fonts } from "@/theme";
import { currentDevice, glRenderer } from "@/world/device-info";
import { StationPlaza, type SceneStats, type WorldObject } from "@/world/station-plaza";

const DEVICE = currentDevice();

/**
 * Workstream D, Phase 1 spike (not linked from the app's menus): one Japanese place rendered
 * with expo-gl + three + @react-three/fiber, to measure NFR-PERF-06 on the phone. Open it
 * with the dev URL /world-spike. Shows time to first frame, fps p50 / p10, draw calls and
 * triangles; "Low detail" remounts the scene with fewer props and no antialiasing or fog.
 */
export default function WorldSpikeScreen() {
  const reduceMotion = useReducedMotion();
  const [lowDetail, setLowDetail] = useState(false);
  const [loadMs, setLoadMs] = useState<number | null>(null);
  const [stats, setStats] = useState<SceneStats | null>(null);
  const [tapped, setTapped] = useState<WorldObject | null>(null);
  const [renderer, setRenderer] = useState("…");
  const mountedAt = useRef(performance.now());
  const device = { ...DEVICE, renderer };

  const onFirstFrame = useCallback(() => {
    const ms = Math.round(performance.now() - mountedAt.current);
    setLoadMs(ms);
    console.log(`[world-spike] first frame after ${ms} ms (lowDetail=${lowDetail})`);
  }, [lowDetail]);

  const onStats = useCallback(
    (next: SceneStats) => {
      setStats(next);
      if (next.frames > 0 && Math.round(next.seconds) % 10 === 0) {
        console.log("[world-spike]", JSON.stringify({ ...next, lowDetail, ...DEVICE, renderer }));
      }
    },
    [lowDetail, renderer],
  );

  const toggleDetail = () => {
    mountedAt.current = performance.now();
    setLoadMs(null);
    setStats(null);
    setLowDetail((v) => !v);
  };

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: "World spike: 駅前" }} />
      <Canvas
        key={lowDetail ? "low" : "full"}
        style={styles.canvas}
        gl={{ antialias: !lowDetail }}
        camera={{ fov: 55, near: 0.1, far: 80, position: [0, 7, 14] }}
        onPointerMissed={() => setTapped(null)}
        onCreated={({ gl }) => setRenderer(glRenderer(gl.getContext()))}
      >
        <StationPlaza
          lowDetail={lowDetail}
          staticCamera={Boolean(reduceMotion)}
          onFirstFrame={onFirstFrame}
          onStats={onStats}
          onTapObject={setTapped}
        />
      </Canvas>

      <View style={styles.panel} pointerEvents="box-none">
        <Text style={styles.device}>
          {device.label} · {device.os} · GPU {device.renderer}
        </Text>
        <Text style={styles.stat}>
          Load {loadMs === null ? "…" : `${loadMs} ms`} · {lowDetail ? "Low" : "Full"} detail
          {reduceMotion ? " · reduce motion (static camera)" : ""}
        </Text>
        {stats && (
          <Text style={styles.stat}>
            {stats.fpsP50} fps p50 · {stats.fpsP10} slow 10% · worst {stats.worstMs} ms ·{" "}
            {stats.calls} draws · {Math.round(stats.triangles / 100) / 10}k tris · {stats.seconds}{" "}
            s
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={toggleDetail}
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        >
          <Text style={styles.buttonText}>{lowDetail ? "Full detail" : "Low detail"}</Text>
        </Pressable>
      </View>

      {tapped && (
        <View style={styles.word} accessibilityLiveRegion="polite">
          <Text style={styles.expression}>{tapped.expression}</Text>
          <Text style={styles.reading}>{tapped.reading}</Text>
          <Text style={styles.meaning}>{tapped.meaning}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  canvas: { flex: 1 },
  panel: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderRadius: 12,
    padding: 10,
  },
  stat: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
  device: { fontSize: 12, color: colors.text },
  button: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginTop: 4,
  },
  buttonText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 13 },
  word: {
    position: "absolute",
    bottom: 24,
    left: 16,
    right: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    alignItems: "center",
  },
  expression: { fontSize: 34, fontFamily: fonts.black, color: colors.text },
  reading: { fontSize: 16, color: colors.text },
  meaning: { fontSize: 15, color: colors.muted },
});
