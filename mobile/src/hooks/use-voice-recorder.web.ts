import { useEffect, useRef, useState } from "react";

import { levelFromSamples, smoothLevel } from "@/lib/mic-level";
import { concatChunks, downsample, encodeWav16, TARGET_RATE } from "@/lib/wav";

/**
 * The web build's recorder (ADR-022, L-63): same interface as use-voice-recorder.ts, so every
 * screen works unchanged. Browsers record WebM/Opus, which the speech service cannot decode, so
 * this captures raw microphone samples with an AudioWorklet and hands over 16 kHz WAV.
 */
export const MAX_SECONDS = 15; // the server rejects longer recordings
export const STOP_TIMEOUT_MS = 5_000;

export type RecorderPhase = "idle" | "starting" | "recording" | "stopping";
export type Take = { uri: string; stoppedAt: number };

/** Browser URIs (blob:) already have a scheme. */
export function fileUri(uri: string): string {
  return uri;
}

// Copies each 128-sample block of the first input channel to the page.
const CAPTURE_WORKLET = `
class LotlCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor("lotl-capture", LotlCapture);
`;

type Session = {
  stream: MediaStream;
  context: AudioContext;
  node: AudioWorkletNode;
  chunks: Float32Array[];
  /** Loudness of the latest block, 0..1. */
  loudness: { current: number };
};

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function openMicrophone(): Promise<Session> {
  // Created inside the tap, before the permission prompt: a context made after an await can
  // start "suspended" (browser autoplay rules) and would then record only silence.
  const context = new AudioContext();
  const resumed = context.state === "suspended" ? context.resume() : Promise.resolve();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    await resumed;
  } catch (e) {
    void context.close();
    throw e;
  }
  if (context.state === "suspended") await context.resume().catch(() => undefined);
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "text/javascript" }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(context, "lotl-capture");
  const chunks: Float32Array[] = [];
  const loudness = { current: 0 };
  node.port.onmessage = (event: MessageEvent<Float32Array>) => {
    chunks.push(event.data);
    loudness.current = Math.max(loudness.current, levelFromSamples(event.data));
  };
  const silent = context.createGain(); // keeps the graph running without playing the microphone
  silent.gain.value = 0;
  context.createMediaStreamSource(stream).connect(node);
  node.connect(silent).connect(context.destination);
  return { stream, context, node, chunks, loudness };
}

async function closeMicrophone(session: Session): Promise<string> {
  session.node.port.onmessage = null;
  session.node.disconnect();
  for (const track of session.stream.getTracks()) track.stop();
  const rate = session.context.sampleRate;
  await session.context.close();
  const samples = downsample(concatChunks(session.chunks), rate, TARGET_RATE);
  if (samples.length === 0) throw new Error("no audio captured");
  return URL.createObjectURL(new Blob([encodeWav16(samples)], { type: "audio/wav" }));
}

/** Tap to start, tap again to stop; the WAV recording is handed to `onTake` (upload and score). */
export function useVoiceRecorder(onTake: (take: Take) => Promise<void>) {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const phaseRef = useRef<RecorderPhase>("idle");
  const onTakeRef = useRef(onTake);
  const session = useRef<Session | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    onTakeRef.current = onTake;
  }, [onTake]);

  // Leaving the screen mid-recording releases the microphone.
  useEffect(
    () => () => {
      stopTicker();
      const open = session.current;
      session.current = null;
      if (open) void closeMicrophone(open).then(URL.revokeObjectURL, () => undefined);
    },
    [],
  );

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
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      return fail("This browser cannot record audio. Please use a recent Chrome, Edge or Firefox.");
    }
    try {
      session.current = await openMicrophone();
    } catch (e) {
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      return fail(
        denied
          ? "Microphone permission is needed for speaking practice. Allow it in the browser's address bar."
          : "The microphone could not be started. Please try again.",
        e,
      );
    }
    startedAt.current = Date.now();
    go("recording");
    ticker.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(elapsed);
      const loudness = session.current?.loudness;
      // The loudest block since the last tick, so short syllables still move the meter.
      const now = loudness?.current ?? 0;
      if (loudness) loudness.current = 0;
      setLevel((previous) => smoothLevel(previous, now));
      if (elapsed >= MAX_SECONDS) void finish();
    }, 100);
  }

  async function finish() {
    if (phaseRef.current !== "recording") return; // a tap and the auto-stop can race
    go("stopping");
    stopTicker();
    const open = session.current;
    session.current = null;
    const stoppedAt = Date.now();
    let uri: string | null = null;
    try {
      if (open) uri = await closeMicrophone(open);
    } catch (e) {
      return fail("Nothing was recorded. Please try again.", e);
    }
    if (!uri) return fail("Nothing was recorded. Please try again.");
    try {
      await onTakeRef.current({ uri, stoppedAt });
    } catch (e) {
      setError(describe(e));
      console.warn("[voice] handling the recording failed", describe(e));
    } finally {
      URL.revokeObjectURL(uri); // uploaded (or failed): the bytes are no longer needed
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
    isBusy: phase === "starting" || phase === "stopping",
    seconds,
    /** Loudness of the microphone, 0..1, while recording (drives the record button). */
    level,
    error,
  };
}
