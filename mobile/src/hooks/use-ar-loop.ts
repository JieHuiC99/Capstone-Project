import type { CameraView } from "expo-camera";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { detectFrame, discardSnapshot, type DetectResult } from "@/lib/ar";

/** About one frame a second (ADR-016); a slow round trip simply makes the next frame later. */
export const FRAME_INTERVAL_MS = 1_000;
/** After this many failed frames in a row the loop stops and offers a retry. */
export const MAX_FAILURES = 3;

/**
 * The camera-AR capture loop (FR-AR-01). It takes a snapshot, uploads it and waits for the tags
 * before taking the next one, so at most one request is ever in flight. It runs only while
 * `active` (screen focused, camera ready, no recording or speech in progress) and stops after
 * MAX_FAILURES errors in a row. Each snapshot is deleted from the phone after upload.
 *
 * It also measures the phone's round trip per frame (capture finished -> tags handed to the
 * screen) and reports it with the next frame (NFR-PERF-04).
 */
export function useArLoop(
  camera: RefObject<CameraView | null>,
  active: boolean,
  onResult: (result: DetectResult) => void,
) {
  const [error, setError] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const [runs, setRuns] = useState(0); // bumped by retry() to restart the loop
  const onResultRef = useRef(onResult);
  const previous = useRef<{ frameId: number; clientMs: number } | undefined>(undefined);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (!active || stalled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    async function tick() {
      if (cancelled) return;
      const started = Date.now();
      try {
        const picture = await camera.current?.takePictureAsync({ quality: 0.5, shutterSound: false });
        if (!picture) throw new Error("The camera is not ready yet.");
        if (cancelled) {
          discardSnapshot(picture.uri);
          return;
        }
        const captured = Date.now();
        const result = await detectFrame(picture.uri, previous.current);
        if (cancelled) return;
        onResultRef.current(result);
        previous.current = { frameId: result.frame_id, clientMs: Date.now() - captured };
        failures = 0;
        setError(null);
      } catch (e) {
        if (cancelled) return;
        failures += 1;
        setError(e instanceof Error ? e.message : String(e));
        if (failures >= MAX_FAILURES) {
          setStalled(true);
          return;
        }
      }
      timer = setTimeout(tick, Math.max(0, FRAME_INTERVAL_MS - (Date.now() - started)));
    }

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, stalled, runs, camera]);

  const retry = useCallback(() => {
    setStalled(false);
    setError(null);
    setRuns((n) => n + 1);
  }, []);

  return { error, stalled, retry };
}
