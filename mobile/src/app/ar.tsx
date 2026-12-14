/**
 * Camera AR (FR-AR-01..04, ADR-016/017): Look & label, What's this?, Lotl's hunt, Say it.
 *
 * "Camera-based AR": about once a second a small snapshot is sent to the laptop's object detector
 * and the tags are drawn on each object's box on the live preview (no surface tracking). Tapping
 * a tag opens the word sheet; tapping anywhere else (or "What's this?") asks CLIP what is there.
 * Snapshots are deleted from the phone after upload and never stored on the server (NFR-PRIV-02).
 * The camera is unmounted whenever the screen is not focused (only one preview may be active).
 *
 * In a browser (ADR-030) the screen is live and automatic instead: the object detector runs on the
 * learner's own device on every frame (components/live-ar.web.tsx), with no buttons. The server
 * path below stays for the Android app and for browsers that cannot run the detector.
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Linking from "expo-linking";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArWordSheet, type SheetChoice } from "@/components/ar-word-sheet";
import { LIVE_AR_SUPPORTED, LiveAr } from "@/components/live-ar";
import { Lotl, type LotlEmotion } from "@/components/lotl";
import { Backdrop, Body, Button, CenteredLoading, EmptyState, ErrorMessage } from "@/components/ui";
import { useArLoop } from "@/hooks/use-ar-loop";
import { useVoiceRecorder, type Take } from "@/hooks/use-voice-recorder";
import { ApiError, errorMessage } from "@/lib/api";
import {
  getHunt,
  identifyFrame,
  sayIt,
  sayVerdict,
  sendHuntResult,
  SNAPSHOT_OPTIONS,
  STATUS_TEXT,
  tagLabel,
  type ArStatus,
  type ArTag,
  type Crop,
  type DetectResult,
  type SayResult,
} from "@/lib/ar";
import { boxToView, labelPosition, pickPictureSize, viewPointToImageCrop, type Size } from "@/lib/ar-geometry";
import { getFeatures, type Features } from "@/lib/features";
import { currentTarget, huntReducer, initialHunt } from "@/lib/hunt-machine";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { speakLearning } from "@/lib/speech";
import { romajiOf } from "@/lib/kana-romaji";
import { readingToggle } from "@/lib/subtitles";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, radius, shadows } from "@/theme";

type Mode = "label" | "hunt" | "say";
const MODES: { value: Mode; label: string; icon: "pricetag-outline" | "search-outline" | "mic-outline" }[] = [
  { value: "label", label: "Look & label", icon: "pricetag-outline" },
  { value: "hunt", label: "Lotl's hunt", icon: "search-outline" },
  { value: "say", label: "Say it", icon: "mic-outline" },
];
const LABEL_SIZE: Size = { width: 170, height: 50 };
// 10 Dec feedback: in a browser the camera only labels things (one Scan at most); Lotl's hunt,
// What's this? and Say it are left out there.
const LABEL_ONLY = Platform.OS === "web"; // used to keep labels on screen
const CENTRE_FRACTION = 0.5;
const HEADER_HEIGHT = 56; // the transparent stack header above the floating mode chips // What's this? without a tap looks at the middle half of the view

/** A square crop around a point of the preview (or its centre), normalised to the snapshot. */
function cropFor(point: { x: number; y: number } | null, image: Size | null, view: Size): Crop {
  const at = point ?? { x: view.width / 2, y: view.height / 2 };
  const fraction = point ? 0.35 : CENTRE_FRACTION;
  // Before the first frame the snapshot size is unknown; the preview's own aspect is close enough.
  return viewPointToImageCrop(at, image ?? view, view, fraction);
}

export default function ArScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [features, setFeatures] = useState<Features | null>(null);
  const language = useProfile().profile?.target_language ?? "ja";
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  // Set when this browser cannot run the on-device detector; the server path takes over.
  const [deviceFailed, setDeviceFailed] = useState(false);
  const onUnavailable = useCallback(() => setDeviceFailed(true), []);

  useEffect(() => {
    void getFeatures().then(setFeatures);
  }, []);

  if (!features) return <CenteredLoading label="Getting the camera ready…" />;
  if (LIVE_AR_SUPPORTED && features.ar_on_device !== false && !deviceFailed) {
    return focused ? (
      <LiveAr topInset={insets.top + HEADER_HEIGHT} onUnavailable={onUnavailable} />
    ) : (
      <View style={styles.root} />
    );
  }
  if (!permission) return <CenteredLoading label="Getting the camera ready…" />;
  if (!features.ar) {
    return (
      <Backdrop>
        <EmptyState
          title="Camera AR is switched off"
          body="The server is not running the object detector. Everything else still works."
          emotion="sleepy"
        />
      </Backdrop>
    );
  }
  if (!permission.granted) {
    return (
      <Backdrop>
        <EmptyState
          title="Lotl needs the camera"
          body="Point your camera at everyday things and Lotl names them in the language you are learning. Snapshots are sent to the app's server, used once and never saved."
          emotion="encouraging"
        >
          {permission.canAskAgain ? (
            <Button title="Allow camera" icon="camera-outline" onPress={() => void requestPermission()} />
          ) : (
            <>
              <Body>Camera access is turned off for Lotl. You can turn it on in your phone's settings.</Body>
              <Button title="Open settings" icon="settings-outline" onPress={() => void Linking.openSettings()} />
            </>
          )}
        </EmptyState>
      </Backdrop>
    );
  }
  return (
    <ArCamera
      sayAvailable={features.speech_input && features.ar_say_languages.includes(language)}
      live={features.ar_live_labels ?? true}
    />
  );
}

function ArCamera({ sayAvailable, live }: { sayAvailable: boolean; live: boolean }) {
  // 16 Dec: the same reading switch as Talk with Lotl, so a beginner can read the word (romaji for
  // Japanese; Korean and Chinese readings are already romanization and pinyin).
  const { profile, update: updateProfile } = useProfile();
  const reading = profile ? readingToggle(profile) : null;
  const romaji = (item: { expression: string; reading: string }) =>
    profile?.target_language === "ja" && reading?.on ? romajiOf(item.expression, item.reading) : "";
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  // A phone stacks Lotl's line above the actions; side by side leaves the buttons too little room.
  const narrow = screen.width < 480;
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [frame, setFrame] = useState<DetectResult | null>(null);
  const [mode, setMode] = useState<Mode>("label");
  const [statuses, setStatuses] = useState<Record<number, ArStatus>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [hunt, dispatch] = useReducer(huntReducer, initialHunt);
  const [sayItem, setSayItem] = useState<ArTag | null>(null);
  const [sayResult, setSayResult] = useState<SayResult | null>(null);
  const [sayBusy, setSayBusy] = useState(false);
  const [sayError, setSayError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetChoice[] | null>(null);
  const [identifying, setIdentifying] = useState(false);

  const onTake = useCallback(
    async ({ uri }: Take) => {
      if (!sayItem) return;
      setSayBusy(true);
      setSayError(null);
      try {
        setSayResult(await sayIt(sayItem.item.id, uri));
      } catch (e) {
        setSayError(errorMessage(e));
      } finally {
        setSayBusy(false);
      }
    },
    [sayItem],
  );
  const recorder = useVoiceRecorder(onTake);

  // Capture only when nothing else needs the phone's attention.
  const busy =
    recorder.isRecording ||
    recorder.isBusy ||
    sayBusy ||
    speaking ||
    identifying ||
    sheet !== null || // tags freeze while the word sheet is open
    hunt.phase === "submitting";
  const active = focused && ready && !busy && !(mode === "say" && sayItem !== null);

  const onResult = useCallback(
    (result: DetectResult) => {
      setFrame(result);
      if (mode === "hunt") dispatch({ type: "detected", itemIds: result.tags.map((t) => t.item.id) });
    },
    [mode],
  );
  const loop = useArLoop(camera, active, onResult, live);
  // Tap-to-scan (hosted demo): one Scan labels everything in view; tags stay until the next one.
  const scanButton = live ? null : (
    <Button
      title={loop.scanning ? "Scanning…" : "Scan"}
      icon="pricetags-outline"
      variant="secondary"
      onPress={loop.scan}
      loading={loop.scanning}
      disabled={!ready || busy}
    />
  );

  // Hunt: load targets on entering the mode; send each outcome once.
  useEffect(() => {
    if (mode !== "hunt") return;
    dispatch({ type: "restart" });
    getHunt()
      .then((r) => dispatch({ type: "loaded", targets: r.targets }))
      .catch(() => dispatch({ type: "loaded", targets: [] }));
  }, [mode]);

  const target = currentTarget(hunt);
  useEffect(() => {
    if (hunt.phase !== "submitting" || !target || !hunt.outcome) return;
    sendHuntResult(target.card_id, hunt.outcome)
      .then(() => dispatch({ type: "submitted" }))
      .catch((e) =>
        dispatch({
          type: "failed",
          message: e instanceof ApiError && e.status === 409 ? LOTL_LINES.arNotSeen : errorMessage(e),
        }),
      );
  }, [hunt.phase, hunt.outcome, target]);

  async function onCameraReady() {
    try {
      const sizes = (await camera.current?.getAvailablePictureSizesAsync()) ?? [];
      setPictureSize(pickPictureSize(sizes));
    } catch {
      // keep the default size; the server still caps frames at 500 KB
    }
    setReady(true);
  }

  function onTag(tag: ArTag) {
    if (mode === "say") {
      setSayItem(tag);
      setSayResult(null);
      setSayError(null);
      // Tapping the tag is the cue to speak (5 Dec feedback: saying the word did nothing,
      // because the mic only started from a separate unlabelled button).
      if (recorder.phase === "idle") void recorder.toggle();
      return;
    }
    setNotice(null);
    setSheet([{ item: tag.item, status: statuses[tag.item.id] ?? tag.status, english: tag.english }]);
  }

  /** What's this? (FR-AR-04): a fresh snapshot of the tapped spot (or the centre) to CLIP. */
  async function identifyAt(point: { x: number; y: number } | null) {
    if (identifying || !ready || mode === "say") return;
    setIdentifying(true);
    setNotice(LOTL_LINES.thinking);
    try {
      const picture = await camera.current?.takePictureAsync(SNAPSHOT_OPTIONS);
      if (!picture) throw new Error("The camera is not ready yet.");
      const image = frame ? { width: frame.width, height: frame.height } : null;
      const result = await identifyFrame(picture.uri, cropFor(point, image, view));
      if (!result.candidates.length) {
        setNotice(LOTL_LINES.arNotSure);
        return;
      }
      setNotice(null);
      if (mode === "hunt") dispatch({ type: "detected", itemIds: [result.candidates[0].item.id] });
      setSheet(
        result.candidates.map((c) => ({
          item: c.item,
          status: statuses[c.item.id] ?? c.status,
          english: c.english,
          score: c.score,
        })),
      );
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setIdentifying(false);
    }
  }

  function onSaved(itemId: number, status: ArStatus) {
    setStatuses((s) => ({ ...s, [itemId]: status }));
    setNotice(LOTL_LINES.arSaved);
  }

  function changeMode(next: Mode) {
    setMode(next);
    setSayItem(null);
    setSayResult(null);
    setNotice(null);
  }

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setView({ width, height });
  };

  const image = frame ? { width: frame.width, height: frame.height } : null;
  const tags = frame?.tags ?? [];
  const lotl = lotlFor(mode, hunt.phase, hunt.outcome, hunt.error, sayAvailable);

  return (
    <View style={styles.root}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onLayout={onLayout}
        onPress={(e) => void identifyAt({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })}
        disabled={mode === "say" || LABEL_ONLY}
        accessibilityRole="button"
        accessibilityLabel="Camera view. Double tap to ask Lotl what is in the middle."
        accessibilityHint="Lotl names the object and shows its word."
      >
        {focused ? (
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            animateShutter={false}
            pictureSize={pictureSize}
            onCameraReady={() => void onCameraReady()}
            onMountError={(e) => setNotice(e.message)}
          />
        ) : null}
        {loop.scanning || identifying ? <ScanSweep height={view.height} /> : null}
        {mode !== "say" && !LABEL_ONLY ? (
          <View pointerEvents="none" style={styles.reticleWrap}>
            <View style={[styles.reticle, identifying && styles.reticleBusy]} />
          </View>
        ) : null}
        {image && view.width
          ? tags.map((tag, i) => {
              const rect = boxToView(tag.box, image, view);
              if (!rect) return null;
              const pos = labelPosition(rect, LABEL_SIZE, view);
              const hidden = mode === "say";
              const status = statuses[tag.item.id] ?? tag.status;
              const isTarget = mode === "hunt" && target?.item.id === tag.item.id;
              return (
                <View key={`${tag.class_id}-${i}`} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                  <View pointerEvents="none" style={[styles.boxHalo, rect]}>
                    <View style={[styles.box, isTarget && styles.boxTarget]} />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tagLabel({ ...tag, status }, hidden)}
                    onPress={() => onTag(tag)}
                    hitSlop={6}
                    style={[styles.tag, { left: pos.left, top: pos.top, maxWidth: LABEL_SIZE.width }]}
                  >
                    {hidden ? (
                      <View style={styles.tagRow}>
                        <Ionicons name="mic" size={16} color={palette.roseDeep} />
                        <Text style={styles.tagWord}>?</Text>
                      </View>
                    ) : (
                      <>
                        <Text style={styles.tagWord} numberOfLines={1}>
                          {tag.item.expression}
                        </Text>
                        <View style={styles.tagRow}>
                          <Text style={styles.tagReading} numberOfLines={1}>
                            {[tag.item.reading !== tag.item.expression ? tag.item.reading : "", romaji(tag.item), tag.english]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                          <Text style={[styles.status, styles[`status_${status}`]]}>{STATUS_TEXT[status]}</Text>
                        </View>
                      </>
                    )}
                  </Pressable>
                </View>
              );
            })
          : null}
      </Pressable>

      {sheet ? <ArWordSheet choices={sheet} onClose={() => setSheet(null)} onSaved={onSaved} /> : null}

      {/* Full-screen camera (4 Dec feedback): modes float at the top, controls in a bottom sheet. */}
      <View
        pointerEvents="box-none"
        style={[styles.topBar, { paddingTop: insets.top + HEADER_HEIGHT }, LABEL_ONLY && { display: "none" }]}
      >
        <View style={styles.modes} accessibilityRole="tablist">
          {MODES.filter((m) => m.value !== "say" || sayAvailable).map((m) => {
            const selected = m.value === mode;
            return (
              <Pressable
                key={m.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={m.label}
                onPress={() => changeMode(m.value)}
                style={[styles.mode, selected && styles.modeSelected]}
              >
                <Ionicons name={m.icon} size={16} color={selected ? "#FFFFFF" : palette.roseDeep} />
                <Text style={[styles.modeText, selected && styles.modeTextSelected]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {profile?.target_language === "ja" && reading ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={`${reading.label} under the words`}
            accessibilityState={{ checked: reading.on }}
            onPress={() => void updateProfile(reading.changes(!reading.on)).catch(() => undefined)}
            style={[styles.mode, reading.on && styles.modeSelected, { alignSelf: "center", marginTop: 8 }]}
          >
            <Ionicons name="text" size={16} color={reading.on ? "#FFFFFF" : palette.roseDeep} />
            <Text style={[styles.modeText, reading.on && styles.modeTextSelected]}>{reading.label}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + 14, maxHeight: Math.round(screen.height * 0.55) }]}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={[styles.prompt, narrow && styles.promptStacked]} keyboardShouldPersistTaps="handled">
          <Lotl emotion={lotl.emotion} size="sm" say={lotl.line} />
          <View style={[styles.promptBody, narrow && styles.promptBodyStacked]}>
            {mode === "label" ? (
              <>
                <Text style={styles.help}>
                  {LABEL_ONLY
                    ? tags.length
                      ? "Tap a word for details."
                      : loop.scanning
                        ? "Lotl is looking…"
                        : "Point at something and press Scan."
                    : tags.length
                    ? "Tap a word for details. Tap anything else to ask Lotl."
                    : live
                      ? "Point at something, then tap it or press What's this?"
                      : loop.scanning
                        ? "Lotl is looking…"
                        : "Lotl scans on its own every 20 seconds. Press Scan to look now, or tap one thing to ask Lotl."}
                </Text>
                <View style={styles.actions}>
                  {LABEL_ONLY && live ? null : scanButton}
                  {LABEL_ONLY ? null : (
                    <Button
                      title={identifying ? "Looking…" : "What's this?"}
                      icon="scan-outline"
                      onPress={() => void identifyAt(null)}
                      loading={identifying}
                      disabled={!ready}
                    />
                  )}
                </View>
              </>
            ) : null}

            {mode === "hunt" && target && (hunt.phase === "prompting" || hunt.phase === "submitting") ? (
              <>
                <Text style={styles.huntWord} accessibilityRole="header">
                  {target.item.expression}
                </Text>
                {target.item.reading && target.item.reading !== target.item.expression ? (
                  <Text style={styles.help}>{[target.item.reading, romaji(target.item)].filter(Boolean).join(" · ")}</Text>
                ) : null}
                {hunt.hinted ? <Text style={styles.hint}>Clue: {target.hint}</Text> : null}
                <View style={styles.actions}>
                  {!hunt.hinted ? (
                    <Button title="Hint" variant="secondary" onPress={() => dispatch({ type: "hint" })} />
                  ) : null}
                  <Button title="Give up" variant="secondary" onPress={() => dispatch({ type: "giveUp" })} />
                  <Button title="Can't find one" variant="secondary" onPress={() => dispatch({ type: "skip" })} />
                  <Button
                    title={identifying ? "Looking…" : "Is it this?"}
                    icon="scan-outline"
                    variant="accent"
                    onPress={() => void identifyAt(null)}
                    loading={identifying}
                  />
                </View>
              </>
            ) : null}
            {mode === "hunt" && hunt.phase === "result" ? (
              <Button title="Next" icon="arrow-forward" onPress={() => dispatch({ type: "next" })} />
            ) : null}
            {mode === "hunt" && hunt.phase === "done" ? (
              <Text style={styles.help}>
                Found {hunt.found} of {hunt.targets.length}. Each one counted as a review.
              </Text>
            ) : null}

            {mode === "say" && !sayItem ? (
              <>
                <Text style={styles.help}>
                  {tags.length
                    ? "Tap a hidden tag and say the word. The mic starts by itself."
                    : "Lotl is finding things to name. Tags appear here in a moment."}
                </Text>
                {scanButton}
              </>
            ) : null}
            {mode === "say" && sayItem ? (
              <>
                {recorder.isRecording ? (
                  <Text style={styles.sayStatus} accessibilityLiveRegion="polite">
                    Listening… say the word, then press Stop and check.
                  </Text>
                ) : recorder.isBusy || sayBusy ? (
                  <Text style={styles.sayStatus} accessibilityLiveRegion="polite">
                    Checking what you said…
                  </Text>
                ) : sayResult ? (
                  <View style={styles.sayResult} accessibilityLiveRegion="polite">
                    <Text style={[styles.sayVerdict, sayVerdict(sayResult.score).good && styles.sayGood]}>
                      {sayVerdict(sayResult.score).title} · {sayResult.score}/100
                    </Text>
                    <Text style={styles.huntWord}>{sayResult.item.expression}</Text>
                    <Text style={styles.help}>
                      {[
                        sayResult.item.reading !== sayResult.item.expression ? sayResult.item.reading : "",
                        romaji(sayResult.item),
                        sayItem.english,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    <Text style={styles.help}>We heard: {sayResult.transcript || "(nothing clear)"}</Text>
                  </View>
                ) : (
                  <Text style={styles.help}>What is this called? Press Say it and speak.</Text>
                )}
                <View style={styles.actions}>
                  {recorder.isRecording ? (
                    <Button
                      title={`Stop and check · ${recorder.seconds}s`}
                      icon="stop"
                      variant="accent"
                      onPress={() => void recorder.toggle()}
                    />
                  ) : (
                    <Button
                      title={sayResult ? "Try again" : "Say it"}
                      icon="mic"
                      onPress={() => void recorder.toggle()}
                      loading={recorder.isBusy || sayBusy}
                      disabled={recorder.isBusy || sayBusy}
                    />
                  )}
                  {sayResult ? (
                    <Button
                      title="Hear it"
                      icon="volume-high"
                      variant="secondary"
                      onPress={() => void speakLearning(sayResult.item.expression)}
                    />
                  ) : null}
                  {!recorder.isRecording ? (
                    <Button
                      title={sayResult ? "Next word" : "Back to camera"}
                      variant="secondary"
                      onPress={() => {
                        setSayItem(null);
                        setSayResult(null);
                      }}
                      disabled={recorder.isBusy || sayBusy}
                    />
                  ) : null}
                </View>
                <ErrorMessage message={sayError ?? recorder.error} />
              </>
            ) : null}

            {notice ? <Text style={styles.help}>{notice}</Text> : null}
            {!live && !loop.stalled && loop.error ? <ErrorMessage message={loop.error} /> : null}
            {loop.stalled ? (
              <>
                <ErrorMessage message={loop.error ?? "Lost touch with the server."} />
                <Button title="Try again" icon="refresh" onPress={loop.retry} />
              </>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/** A soft band sweeping down the camera while Lotl looks (Scan or What's this?). */
function ScanSweep({ height }: { height: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced || !height) return;
    y.value = withRepeat(withTiming(height, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [height, reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (reduced) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.sweep, style]}>
      <LinearGradient
        colors={["rgba(46,196,182,0)", "rgba(46,196,182,0.45)", "rgba(46,196,182,0)"]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

function lotlFor(
  mode: Mode,
  phase: string,
  outcome: string | null,
  error: string | null,
  sayAvailable: boolean,
): { emotion: LotlEmotion; line: string } {
  if (mode === "hunt") {
    if (phase === "empty") return { emotion: "sleepy", line: LOTL_LINES.arNothingToHunt };
    if (phase === "done") return { emotion: "excited", line: LOTL_LINES.arHuntDone };
    if (phase === "result") {
      return outcome === "found" || outcome === "found_after_hint"
        ? { emotion: "proud", line: LOTL_LINES.arFound }
        : { emotion: "encouraging", line: LOTL_LINES.arGaveUp };
    }
    if (error) return { emotion: "confused", line: error };
    return { emotion: "thinking", line: LOTL_LINES.arHunt };
  }
  if (mode === "say" && sayAvailable) return { emotion: "listening", line: LOTL_LINES.arSay };
  return { emotion: "happy", line: LOTL_LINES.arTapAnything };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000", overflow: "hidden" },
  topBar: { position: "absolute", left: 0, right: 0, top: 0, alignItems: "center", paddingHorizontal: 12 },
  sweep: { position: "absolute", left: 0, right: 0, top: -60, height: 120 },
  // A white halo around a rose border, so the box reads on light and dark backgrounds alike.
  boxHalo: { position: "absolute", borderWidth: 2, borderColor: "#FFFFFF", borderRadius: 12 },
  box: { flex: 1, borderWidth: 3, borderColor: palette.rose, borderRadius: 10 },
  boxTarget: { borderColor: palette.lotlTeal, borderWidth: 4 },
  reticleWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  reticle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: "rgba(255, 255, 255, 0.85)",
    borderStyle: "dashed",
  },
  reticleBusy: { borderColor: palette.lotlTeal, borderStyle: "solid" },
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
  // Frosted sheet over the camera; centred and narrower on a wide browser window.
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignSelf: "center",
    width: "100%",
    maxWidth: 620,
    marginHorizontal: "auto",
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 10,
    backgroundColor: "rgba(255, 247, 249, 0.9)",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    ...shadows.lift,
  },
  modes: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
    justifyContent: "center",
    padding: 5,
    borderRadius: 999,
    backgroundColor: "rgba(42, 21, 32, 0.45)",
  },
  mode: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: palette.lotlPink,
    backgroundColor: palette.paper,
  },
  modeSelected: { backgroundColor: palette.rose, borderColor: palette.rose },
  modeText: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep },
  modeTextSelected: { color: "#FFFFFF" },
  prompt: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  promptStacked: { flexDirection: "column", alignItems: "stretch" },
  promptBodyStacked: { flex: 0 },
  promptBody: { flex: 1, gap: 6 },
  huntWord: { fontFamily: fonts.black, fontSize: 26, color: palette.ink },
  sayStatus: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: palette.roseDeep },
  sayResult: { gap: 2 },
  sayVerdict: { fontFamily: fonts.bold, fontSize: 16, color: palette.warn },
  sayGood: { color: palette.turquoiseDeep },
  hint: { fontFamily: fonts.semibold, fontSize: 15, color: palette.turquoiseDeep },
  help: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.muted },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
});
