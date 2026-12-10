import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { FrameWindow, type FrameSummary } from "./frame-stats";

/**
 * Measures a 3D world while it runs (NFR-PERF-06): frame times (p50 and slow-tail fps) plus
 * the renderer's draw calls and triangles. Once a second the figures are published on web as
 * `window.__lotlWorld`, so a measuring script (or the browser console) can read them; nothing
 * is shown to learners and nothing is sent anywhere.
 */
export type WorldStats = FrameSummary & { world: string; calls: number; triangles: number; firstFrameMs: number | null };

declare global {
  var __lotlWorld: WorldStats | undefined;
}

export function StatsProbe({ world, mountedAt }: { world: string; mountedAt: number }) {
  const { gl, scene } = useThree(); // TEMP-MEASURE
  const frames = useRef(new FrameWindow());
  const since = useRef(0);
  const firstFrame = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (globalThis.__lotlWorld?.world === world) globalThis.__lotlWorld = undefined;
    },
    [world],
  );

  useFrame((_, delta) => {
    if (Platform.OS !== "web") return;
    if (firstFrame.current === null) firstFrame.current = Math.round(performance.now() - mountedAt);
    frames.current.push(delta * 1000);
    since.current += delta;
    if (since.current < 1) return;
    since.current = 0;
    (globalThis as unknown as { __lotlScene: unknown }).__lotlScene = scene; // TEMP-MEASURE
    const info = gl.info.render; // the last frame's counts
    globalThis.__lotlWorld = {
      world,
      ...frames.current.summary(),
      calls: info.calls,
      triangles: info.triangles,
      firstFrameMs: firstFrame.current,
    };
  });
  return null;
}
