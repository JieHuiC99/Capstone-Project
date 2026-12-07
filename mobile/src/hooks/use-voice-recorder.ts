import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { useEffect, useRef, useState } from "react";

import { levelFromDb, smoothLevel } from "@/lib/mic-level";

/** AAC in MPEG-4 (the only good-quality Android option, ADR-005), mono to halve the upload. */
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, isMeteringEnabled: true };
export const MAX_SECONDS = 15; // the server rejects longer recordings
export const STOP_TIMEOUT_MS = 5_000;

export type RecorderPhase = "idle" | "starting" | "recording" | "stopping";
export type Take = { uri: string; stoppedAt: number };

const TIMED_OUT = Symbol("timed out");

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * React Native uploads a file only from a URI with a scheme; Android recorders can report a
 * bare path (/data/...), which makes the upload fail as a network error.
 */
export function fileUri(uri: string): string {
  return uri.startsWith("/") ? `file://${uri}` : uri;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Tap to start, tap again to stop; the recording is handed to `onTake` (upload and score).
 *
 * The hook keeps its own phase instead of relying on the polled recorder state, stops at
 * MAX_SECONDS with its own timer (the same path as a tap), never waits more than
 * STOP_TIMEOUT_MS for the recorder to stop, and turns every failure into a visible message.
 * `stoppedAt` is the start of the measured round trip (NFR-PERF-01).
 */
export function useVoiceRecorder(onTake: (take: Take) => Promise<void>) {
  const recorder = useAudioRecorder(OPTIONS);
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const phaseRef = useRef<RecorderPhase>("idle");
  const onTakeRef = useRef(onTake);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    onTakeRef.current = onTake;
  }, [onTake]);

  useEffect(() => () => stopTicker(), []);

  function go(next: RecorderPhase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function stopTicker() {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
    setLevel(0);
  }

  function fail(message: string, cause?: unknown) {
    if (cause !== undefined) console.warn(`[voice] ${message}`, describe(cause));
    setError(message);
    stopTicker();
    go("idle");
  }

  async function start() {
    go("starting");
    setSeconds(0);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        return fail("Microphone permission is needed for speaking practice.");
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      return fail("The microphone could not be started. Please try again.", e);
    }
    startedAt.current = Date.now();
    go("recording");
    ticker.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(elapsed);
      let db: number | undefined;
      try {
        db = recorder.getStatus().metering; // dBFS, present because metering is enabled
      } catch {
        db = undefined;
      }
      setLevel((previous) => smoothLevel(previous, levelFromDb(db)));
      if (elapsed >= MAX_SECONDS) void finish();
    }, 100);
  }

  async function finish() {
    if (phaseRef.current !== "recording") return; // a tap and the auto-stop can race
    go("stopping");
    stopTicker();
    let stopped: unknown;
    try {
      stopped = await withTimeout(recorder.stop(), STOP_TIMEOUT_MS);
    } catch (e) {
      console.warn("[voice] recorder.stop() failed", describe(e));
    }
    const stoppedAt = Date.now();
    if (stopped === TIMED_OUT) console.warn("[voice] recorder.stop() did not return in time");
    // Back to playback mode so replies use the loudspeaker; never block on it.
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);

    let uri: string | null = null;
    try {
      uri = recorder.uri ?? recorder.getStatus().url;
    } catch (e) {
      console.warn("[voice] could not read the recording's file", describe(e));
    }
    if (!uri) {
      return fail(
        stopped === TIMED_OUT
          ? "The recording couldn't be stopped. Please try again."
          : "Nothing was recorded. Please try again.",
      );
    }
    try {
      if (__DEV__) console.log(`[voice] recorded ${uri.split(":")[0] || "path"} file, uploading`);
      await onTakeRef.current({ uri: fileUri(uri), stoppedAt });
    } catch (e) {
      // Screens show their own upload errors; this only catches the unexpected.
      setError(describe(e));
      console.warn("[voice] handling the recording failed", describe(e));
    } finally {
      go("idle");
    }
  }

  /** The one handler for the record button. Taps while starting or stopping are ignored. */
  async function toggle() {
    if (phaseRef.current === "idle") {
      setError(null);
      await start();
    } else if (phaseRef.current === "recording") {
      await finish();
    }
  }

  return {
    toggle,
    phase,
    isRecording: phase === "recording",
    /** Starting the microphone, stopping it, or handling the take (upload, score, reply). */
    isBusy: phase === "starting" || phase === "stopping",
    seconds,
    /** Loudness of the microphone, 0..1, while recording (drives the record button). */
    level,
    error,
  };
}
