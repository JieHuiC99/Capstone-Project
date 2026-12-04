import type { CameraView } from "expo-camera";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { detectFrame, discardSnapshot, SNAPSHOT_OPTIONS, type DetectResult } from "@/lib/ar";

/** About one frame a second (ADR-016); a slow round trip simply makes the next frame later. */
export const FRAME_INTERVAL_MS = 1_000;
/** After this many failed frames in a row the loop stops and offers a retry. */
export const MAX_FAILURES = 3;
/**
 * Tap-to-scan mode re-scans on its own this often while the screen is idle (user feedback,
 * 5 Dec: "auto start scanning"). Three frames a minute per learner stays inside the hosted
 * vision model's free per-minute limit; a Scan tap still labels the view at once.
 */
export const AUTO_SCAN_MS = 20_000;

/**
 * The camera-AR capture loop (FR-AR-01). It takes a snapshot, uploads it and waits for the tags
 * before taking the next one, so at most one request is ever in flight. It runs only while
 * `active` (screen focused, camera ready, no recording or speech in progress) and stops after
 * MAX_FAILURES errors in a row. Each snapshot is deleted from the phone after upload.
 *
 * It also measures the phone's round trip per frame (capture finished -> tags handed to the
 * screen) and reports it with the next frame (NFR-PERF-04).
 *
 * With `live` false (the hosted demo, ADR-025) one frame is sent as soon as the loop becomes
 * active, then one every AUTO_SCAN_MS, and one whenever `scan()` is called: each frame costs a
 * share of the hosted model's per-minute limit.
 */
export function useArLoop(
  camera: RefObject<CameraView | null>,
  active: boolean,
  onResult: (result: DetectResult) => void,
  live = true,
) {
  const [error, setError] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const [runs, setRuns] = useState(0); // bumped by retry() to restart the loop
  const [scans, setScans] = useState(0); // bumped by scan() in tap-to-scan mode
  const [scanning, setScanning] = useState(false);
  const handledScan = useRef(0);
  const failuresRef = useRef(0);
  const onResultRef = useRef(onResult);
  const previous = useRef<{ frameId: number; clientMs: number } | undefined>(undefined);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (!active || stalled) return;
    if (!live && handledScan.current === scans) return; // tap-to-scan: wait for scan()
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      if (cancelled) return;
      const started = Date.now();
      if (!live) {
        handledScan.current = scans;
        setScanning(true);
      }
      try {
        const picture = await camera.current?.takePictureAsync(SNAPSHOT_OPTIONS);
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
        failuresRef.current = 0;
        setError(null);
      } catch (e) {
        if (cancelled) return;
        failuresRef.current += 1;
        setError(e instanceof Error ? e.message : String(e));
        if (failuresRef.current >= MAX_FAILURES) {
          setStalled(true);
          return;
        }
      } finally {
        if (!live) setScanning(false);
      }
      if (!live) return; // one frame per tap
      timer = setTimeout(tick, Math.max(0, FRAME_INTERVAL_MS - (Date.now() - started)));
    }

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, stalled, runs, camera, live, scans]);

  // Tap-to-scan: scan on arrival, then now and then while nothing else is happening.
  useEffect(() => {
    if (live || !active || stalled) return;
    if (handledScan.current === 0) setScans((n) => n + 1);
    const timer = setInterval(() => setScans((n) => n + 1), AUTO_SCAN_MS);
    return () => clearInterval(timer);
  }, [live, active, stalled]);

  const retry = useCallback(() => {
    failuresRef.current = 0;
    setStalled(false);
    setError(null);
    setRuns((n) => n + 1);
  }, []);

  const scan = useCallback(() => setScans((n) => n + 1), []);

  return { error, stalled, retry, scan, scanning };
}
