/**
 * Live camera AR in the browser (FR-AR-01, ADR-030).
 *
 * The camera video plays full screen and an object detector (MediaPipe Tasks Vision,
 * EfficientDet-Lite2, served by the app itself) runs on every frame on the learner's own device:
 * no frame is uploaded, nothing costs anything, and there are no buttons to press. A tracker
 * (lib/ar-tracker.ts) smooths the boxes so labels follow objects without flicker; people are
 * never labelled. Tapping a label opens the usual word sheet (Hear it, Save to cards).
 *
 * If the browser cannot run the detector (no WebAssembly / WebGL, model failed to load) the
 * screen falls back to the server detector through `onUnavailable`.
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";

import { ArWordSheet, type SheetChoice } from "@/components/ar-word-sheet";
import { Lotl } from "@/components/lotl";
import { Button } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { detectFrame, getArVocabulary, STATUS_TEXT, wordsByName, type ArStatus, type ArWord } from "@/lib/ar";
import { boxToView, labelPosition, type Size } from "@/lib/ar-geometry";
import {
  emptyTracker,
  fps,
  fromMediaPipe,
  fromZoom,
  keepDetections,
  shownTracks,
  TRACKER,
  updateTracks,
  zoomRegion,
  type MediaPipeDetection,
  type Track,
  type TrackerState,
} from "@/lib/ar-tracker";
import { fonts, palette, radius, shadows } from "@/theme";

export type LiveArProps = { topInset: number; onUnavailable: (reason: string) => void };

export const LIVE_AR_SUPPORTED = true;

const MODEL_PATH = "/models/efficientdet_lite2.tflite";
const WASM_PATH = "/mediapipe";
const MAX_FPS = 15; // ~13 fps measured on Iris Xe (10 Dec); the cap leaves the page room to stay smooth
const LABEL: Size = { width: 168, height: 50 };

type Detector = {
  detectForVideo: (source: HTMLVideoElement | HTMLCanvasElement, ms: number) => { detections: MediaPipeDetection[] };
  close: () => void;
};

type Phase = "camera" | "model" | "running" | "blocked";

type Vision = typeof import("@mediapipe/tasks-vision");
// The module is served from public/mediapipe and imported at runtime: Metro cannot bundle its own
// dynamic import(), and serving it ourselves keeps the detector free of any outside CDN.
const importAt = new Function("url", "return import(url)") as (url: string) => Promise<Vision>;

async function loadDetector(): Promise<{ detector: Detector; delegate: "GPU" | "CPU" }> {
  const { FilesetResolver, ObjectDetector } = await importAt(
    `${window.location.origin}${WASM_PATH}/vision_bundle.mjs`,
  );
  const files = await FilesetResolver.forVisionTasks(`${window.location.origin}${WASM_PATH}`);
  const make = (delegate: "GPU" | "CPU") =>
    ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${window.location.origin}${MODEL_PATH}`, delegate },
      runningMode: "VIDEO",
      scoreThreshold: 0.25,
      maxResults: 12,
    });
  try {
    return { detector: (await make("GPU")) as unknown as Detector, delegate: "GPU" };
  } catch {
    return { detector: (await make("CPU")) as unknown as Detector, delegate: "CPU" };
  }
}

export function LiveAr({ topInset, onUnavailable }: LiveArProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [phase, setPhase] = useState<Phase>("camera");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [videoSize, setVideoSize] = useState<Size | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [rate, setRate] = useState(0);
  const [delegate, setDelegate] = useState<"GPU" | "CPU" | null>(null);
  const [words, setWords] = useState<ArWord[]>([]);
  const [statuses, setStatuses] = useState<Record<number, ArStatus>>({});
  const [sheet, setSheet] = useState<SheetChoice[] | null>(null);
  const [spotted, setSpotted] = useState<Set<string>>(new Set());
  const [attempt, setAttempt] = useState(0);
  const [wordsMissing, setWordsMissing] = useState(false);
  // Scan (ADR-025 fallback, on demand): one picture to the server's vision model; its labels
  // stay for a while alongside the on-device ones.
  const [scanTracks, setScanTracks] = useState<Track[]>([]);
  // Words for what Scan found: it can name objects the on-device model does not know.
  const [scanWords, setScanWords] = useState<Map<string, ArWord>>(new Map());
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paused = useRef(false);
  paused.current = sheet !== null;

  const byName = useMemo(() => wordsByName(words), [words]);
  const byNameRef = useRef(byName);
  byNameRef.current = byName;

  useEffect(() => () => {
    if (scanTimer.current) clearTimeout(scanTimer.current);
  }, []);

  async function scan() {
    const el = video.current;
    if (!el || el.readyState < 2 || scanning) return;
    setScanning(true);
    setScanNote(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      canvas.getContext("2d")?.drawImage(el, 0, 0);
      const result = await detectFrame(canvas.toDataURL("image/jpeg", 0.7));
      const sx = el.videoWidth / (result.width || el.videoWidth);
      const sy = el.videoHeight / (result.height || el.videoHeight);
      const found: Track[] = result.tags
        .filter((t) => t.concept !== "person")
        .map((t, i) => ({
          id: -1 - i, // never clashes with the tracker's ids
          label: t.concept.toLowerCase().replace(/_/g, " "),
          box: [t.box[0] * sx, t.box[1] * sy, t.box[2] * sx, t.box[3] * sy],
          score: t.score,
          hits: TRACKER.minHits,
          misses: 0,
        }));
      const named = new Map<string, ArWord>();
      for (const t of result.tags) {
        const label = t.concept.toLowerCase().replace(/_/g, " ");
        named.set(label, {
          class_id: t.class_id,
          concept: t.concept,
          english: t.english,
          names: [label],
          item: t.item,
          status: t.status,
          card_id: t.card_id,
        });
      }
      setScanWords(named);
      setScanTracks(found);
      if (found.length) {
        setSpotted((s) => new Set([...s, ...found.map((t) => t.label)]));
      } else {
        setScanNote("Lotl looked closely but found nothing it knows here. Try another angle.");
      }
      if (scanTimer.current) clearTimeout(scanTimer.current);
      scanTimer.current = setTimeout(() => setScanTracks([]), 12_000);
    } catch (e) {
      setScanNote(errorMessage(e));
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    getArVocabulary()
      .then((r) => setWords(r.words))
      .catch(() => setWordsMissing(true)); // an older server without the word list
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let detector: Detector | null = null;
    let frame = 0;
    let stopped = false;
    let state: TrackerState = emptyTracker();
    let last = 0;
    let pass = 0;
    const zoomCanvas = document.createElement("canvas");
    const times: number[] = [];

    /** Every other frame: the middle of the view, enlarged, so far or small things are found too. */
    const zoomed = (el: HTMLVideoElement, ms: number) => {
      const region = zoomRegion({ width: el.videoWidth, height: el.videoHeight });
      zoomCanvas.width = region.width;
      zoomCanvas.height = region.height;
      const g = zoomCanvas.getContext("2d");
      if (!g || !detector) return [];
      g.drawImage(el, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
      return fromZoom(fromMediaPipe(detector.detectForVideo(zoomCanvas, ms).detections), region);
    };

    const tick = (now: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(tick);
      const el = video.current;
      if (!detector || !el || el.readyState < 2 || paused.current || document.hidden) return;
      if (now - last < 1000 / MAX_FPS) return;
      last = now;
      let found;
      try {
        pass += 1;
        found = pass % 2 ? fromMediaPipe(detector.detectForVideo(el, now).detections) : zoomed(el, now);
      } catch {
        return; // a dropped frame; the next one is tried
      }
      const known = (label: string) => byNameRef.current.has(label);
      state = updateTracks(state, keepDetections(found, known));
      const shown = shownTracks(state);
      setTracks(shown);
      times.push(now);
      if (times.length > 30) times.shift();
      if (times.length % 10 === 0) setRate(fps(times));
      if (shown.length) {
        setSpotted((s) => {
          const fresh = shown.filter((t) => !s.has(t.label));
          return fresh.length ? new Set([...s, ...fresh.map((t) => t.label)]) : s;
        });
      }
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (stopped) return;
        const denied = e instanceof DOMException && e.name === "NotAllowedError";
        setBlocked(
          denied
            ? "The browser blocked the camera. Allow it from the camera icon in the address bar, then try again."
            : "No camera was found, or another app is using it.",
        );
        setPhase("blocked");
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const el = video.current;
      if (el) {
        el.srcObject = stream;
        el.onloadedmetadata = () => setVideoSize({ width: el.videoWidth, height: el.videoHeight });
        void el.play().catch(() => undefined);
      }
      setPhase("model");
      try {
        const loaded = await loadDetector();
        if (stopped) return loaded.detector.close();
        detector = loaded.detector;
        setDelegate(loaded.delegate);
        setPhase("running");
        frame = requestAnimationFrame(tick);
      } catch (e) {
        if (!stopped) onUnavailable(errorMessage(e));
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      detector?.close();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt, onUnavailable]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setView({ width, height });
  }, []);

  function open(word: ArWord) {
    setSheet([{ item: word.item, status: statuses[word.item.id] ?? word.status, english: word.english }]);
  }

  const line =
    phase === "running"
      ? tracks.length
        ? "Tap a word to hear it or save it."
        : "Point the camera at a cup, a bottle, a book or a phone."
      : phase === "model"
        ? "Getting my eyes ready…"
        : phase === "camera"
          ? "Opening the camera…"
          : "I can't see anything yet.";

  return (
    <View style={styles.root} onLayout={onLayout}>
      <video
        ref={video}
        muted
        playsInline
        autoPlay
        aria-label="Camera view"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
      />

      {videoSize && view.width
        ? [...tracks, ...scanTracks].map((track) => {
            const word = byName.get(track.label) ?? scanWords.get(track.label);
            const rect = boxToView(track.box, videoSize, view);
            if (!word || !rect) return null;
            const pos = labelPosition(rect, LABEL, view);
            const status = statuses[word.item.id] ?? word.status;
            const reading = word.item.reading !== word.item.expression ? word.item.reading : "";
            return (
              <View key={track.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                <View pointerEvents="none" style={[styles.boxHalo, rect]}>
                  <View style={styles.box} />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${word.item.expression}, ${word.english}, ${STATUS_TEXT[status]}`}
                  onPress={() => open(word)}
                  style={[styles.tag, { left: pos.left, top: pos.top, maxWidth: LABEL.width }]}
                >
                  <Text style={styles.tagWord} numberOfLines={1}>
                    {word.item.expression}
                  </Text>
                  <View style={styles.tagRow}>
                    <Text style={styles.tagReading} numberOfLines={1}>
                      {[reading, word.english].filter(Boolean).join(" · ")}
                    </Text>
                    <Text style={[styles.status, styles[`status_${status}`]]}>{STATUS_TEXT[status]}</Text>
                  </View>
                </Pressable>
              </View>
            );
          })
        : null}

      <View pointerEvents="none" style={[styles.chips, { top: topInset + 12 }]}>
        <View style={styles.chip}>
          <View style={[styles.dot, phase === "running" ? styles.dotLive : styles.dotWait]} />
          <Text style={styles.chipText}>
            {phase === "running" ? `Live · on this device${rate ? ` · ${rate} fps` : ""}` : "Starting…"}
          </Text>
        </View>
        {delegate ? (
          <View style={styles.chip}>
            <Ionicons name="lock-closed" size={12} color="#FFFFFF" />
            <Text style={styles.chipText}>Video never leaves your device</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.panel}>
        <Lotl emotion={phase === "blocked" ? "encouraging" : tracks.length ? "happy" : "listening"} size="sm" say={line} />
        <View style={styles.panelBody}>
          {wordsMissing ? (
            <Text style={styles.help}>
              Lotl can see, but the server has no word list yet. It needs the latest update.
            </Text>
          ) : blocked ? (
            <>
              <Text style={styles.help}>{blocked}</Text>
              <Button title="Try again" icon="refresh" onPress={() => setAttempt((n) => n + 1)} />
            </>
          ) : (
            <>
            <Text style={styles.help}>
              {scanNote ? `${scanNote} ` : ""}
              {spotted.size
                ? `${spotted.size} ${spotted.size === 1 ? "thing" : "things"} spotted so far. People are never labelled.`
                : "Labels appear by themselves on the things Lotl knows. Press Scan for a closer look. People are never labelled."}
            </Text>
            <Button
              title={scanning ? "Scanning…" : "Scan"}
              icon="scan-outline"
              onPress={() => void scan()}
              loading={scanning}
              disabled={!videoSize}
            />
            </>
          )}
        </View>
      </View>

      {sheet ? (
        <ArWordSheet
          choices={sheet}
          onClose={() => setSheet(null)}
          onSaved={(itemId, status) => setStatuses((s) => ({ ...s, [itemId]: status }))}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000", overflow: "hidden" },
  boxHalo: { position: "absolute", borderWidth: 2, borderColor: "#FFFFFF", borderRadius: 12 },
  box: { flex: 1, borderWidth: 3, borderColor: palette.rose, borderRadius: 10 },
  tag: {
    position: "absolute",
    backgroundColor: palette.paper,
    borderColor: palette.lotlPink,
    borderWidth: 1.5,
    borderRadius: radius.chip,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minWidth: 48,
    minHeight: 44,
    justifyContent: "center",
    ...shadows.card,
  },
  tagRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  tagWord: { fontFamily: fonts.black, fontSize: 18, color: palette.ink },
  tagReading: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted, flexShrink: 1 },
  status: {
    fontFamily: fonts.bold,
    fontSize: 11,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    overflow: "hidden",
  },
  status_new: { backgroundColor: palette.roseSoft, color: palette.roseDeep },
  status_learning: { backgroundColor: palette.sunSoft, color: palette.warn },
  status_known: { backgroundColor: palette.turquoiseSoft, color: palette.turquoiseDeep },
  chips: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 8, flexWrap: "wrap" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(42, 21, 32, 0.55)",
  },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: "#FFFFFF" },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotLive: { backgroundColor: "#4ADE80" },
  dotWait: { backgroundColor: palette.sun },
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignSelf: "center",
    width: "100%",
    maxWidth: 620,
    marginHorizontal: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "rgba(255, 247, 249, 0.9)",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    ...shadows.lift,
  },
  panelBody: { flex: 1, gap: 8 },
  help: { fontFamily: fonts.medium, fontSize: 14, color: palette.ink, lineHeight: 20 },
});
