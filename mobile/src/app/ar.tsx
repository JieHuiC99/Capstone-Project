/**
 * Camera AR (FR-AR-01..03, ADR-016): Look & label, Lotl's hunt, Say it to catch it.
 *
 * "Camera-based AR": about once a second a small snapshot is sent to the laptop's object detector
 * and the tags are drawn inside each object's box on the live preview (no surface tracking).
 * Snapshots are deleted from the phone after upload and never stored on the server (NFR-PRIV-02).
 * The camera is unmounted whenever the screen is not focused (only one preview may be active).
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Linking from "expo-linking";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Lotl, type LotlEmotion } from "@/components/lotl";
import { RecordButton } from "@/components/record-button";
import { Backdrop, Body, Button, CenteredLoading, EmptyState, ErrorMessage } from "@/components/ui";
import { useArLoop } from "@/hooks/use-ar-loop";
import { useVoiceRecorder, type Take } from "@/hooks/use-voice-recorder";
import { ApiError, errorMessage } from "@/lib/api";
import {
  addArCard,
  getHunt,
  sayIt,
  sendHuntResult,
  tagLabel,
  type ArStatus,
  type ArTag,
  type DetectResult,
  type SayResult,
} from "@/lib/ar";
import { boxToView, pickPictureSize, tagPosition, type Size } from "@/lib/ar-geometry";
import { getFeatures, type Features } from "@/lib/features";
import { currentTarget, huntReducer, initialHunt } from "@/lib/hunt-machine";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { speakLearning } from "@/lib/speech";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, radius } from "@/theme";

type Mode = "label" | "hunt" | "say";
const MODES: { value: Mode; label: string; icon: "pricetag-outline" | "search-outline" | "mic-outline" }[] = [
  { value: "label", label: "Look & label", icon: "pricetag-outline" },
  { value: "hunt", label: "Lotl's hunt", icon: "search-outline" },
  { value: "say", label: "Say it", icon: "mic-outline" },
];
const TAG_SIZE: Size = { width: 150, height: 54 }; // used to keep tags inside their box
const STATUS_TEXT: Record<ArStatus, string> = { new: "New", learning: "Learning", known: "Known" };

export default function ArScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [features, setFeatures] = useState<Features | null>(null);
  const language = useProfile().profile?.target_language ?? "ja";

  useEffect(() => {
    void getFeatures().then(setFeatures);
  }, []);

  if (!features || !permission) return <CenteredLoading label="Getting the camera ready…" />;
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
  return <ArCamera sayAvailable={features.speech_input && features.ar_say_languages.includes(language)} />;
}

function ArCamera({ sayAvailable }: { sayAvailable: boolean }) {
  const focused = useIsFocused();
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
  const busy = recorder.isRecording || recorder.isBusy || sayBusy || speaking || hunt.phase === "submitting";
  const active = focused && ready && !busy && !(mode === "say" && sayItem !== null);

  const onResult = useCallback(
    (result: DetectResult) => {
      setFrame(result);
      if (mode === "hunt") dispatch({ type: "detected", itemIds: result.tags.map((t) => t.item.id) });
    },
    [mode],
  );
  const loop = useArLoop(camera, active, onResult);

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

  async function onTag(tag: ArTag) {
    if (mode === "say") {
      setSayItem(tag);
      setSayResult(null);
      setSayError(null);
      return;
    }
    setSpeaking(true);
    const spoke = await speakLearning(tag.item.expression, () => setSpeaking(false));
    if (!spoke) setSpeaking(false);
    const status = statuses[tag.item.id] ?? tag.status;
    if (status !== "new") return;
    try {
      const added = await addArCard(tag.item.id);
      setStatuses((s) => ({ ...s, [tag.item.id]: added.status }));
      setNotice(added.created ? `${tag.item.expression} saved to your cards.` : null);
    } catch (e) {
      setNotice(errorMessage(e));
    }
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
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <View style={styles.preview} onLayout={onLayout}>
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
        {image && view.width
          ? tags.map((tag, i) => {
              const rect = boxToView(tag.box, image, view);
              if (!rect) return null;
              const pos = tagPosition(rect, TAG_SIZE, view);
              const hidden = mode === "say";
              const status = statuses[tag.item.id] ?? tag.status;
              const isTarget = mode === "hunt" && target?.item.id === tag.item.id;
              return (
                <View key={`${tag.class_id}-${i}`} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                  <View pointerEvents="none" style={[styles.box, rect, isTarget && styles.boxTarget]} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tagLabel({ ...tag, status }, hidden)}
                    onPress={() => void onTag(tag)}
                    style={[styles.tag, { left: pos.left, top: pos.top, maxWidth: TAG_SIZE.width }]}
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
                          {tag.item.reading && tag.item.reading !== tag.item.expression ? (
                            <Text style={styles.tagReading} numberOfLines={1}>
                              {tag.item.reading}
                            </Text>
                          ) : null}
                          <Text style={[styles.status, styles[`status_${status}`]]}>{STATUS_TEXT[status]}</Text>
                        </View>
                      </>
                    )}
                  </Pressable>
                </View>
              );
            })
          : null}
      </View>

      <View style={styles.panel}>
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

        <View style={styles.prompt}>
          <Lotl emotion={lotl.emotion} size="sm" say={lotl.line} />
          <View style={styles.promptBody}>
            {mode === "label" ? (
              <Text style={styles.help}>
                {tags.length ? "Tap a word to hear it and save it." : "Point the camera at a cup, chair, book…"}
              </Text>
            ) : null}

            {mode === "hunt" && target && (hunt.phase === "prompting" || hunt.phase === "submitting") ? (
              <>
                <Text style={styles.huntWord} accessibilityRole="header">
                  {target.item.expression}
                </Text>
                {target.item.reading && target.item.reading !== target.item.expression ? (
                  <Text style={styles.help}>{target.item.reading}</Text>
                ) : null}
                {hunt.hinted ? <Text style={styles.hint}>Clue: {target.hint}</Text> : null}
                <View style={styles.actions}>
                  {!hunt.hinted ? (
                    <Button title="Hint" variant="secondary" onPress={() => dispatch({ type: "hint" })} />
                  ) : null}
                  <Button title="Give up" variant="secondary" onPress={() => dispatch({ type: "giveUp" })} />
                  <Button title="Can't find one" variant="secondary" onPress={() => dispatch({ type: "skip" })} />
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

            {mode === "say" && !sayItem ? <Text style={styles.help}>Tap a hidden tag, then say the word.</Text> : null}
            {mode === "say" && sayItem ? (
              <>
                {sayResult ? (
                  <Text style={styles.huntWord} accessibilityLiveRegion="polite">
                    {sayResult.item.expression} · {sayResult.score}
                  </Text>
                ) : (
                  <Text style={styles.help}>What is this called?</Text>
                )}
                {sayResult ? <Text style={styles.help}>We heard: {sayResult.transcript}</Text> : null}
                <View style={styles.actions}>
                  <RecordButton
                    compact
                    recording={recorder.isRecording}
                    busy={recorder.isBusy || sayBusy}
                    seconds={recorder.seconds}
                    onPress={() => void recorder.toggle()}
                  />
                  <Button title="Back to camera" variant="secondary" onPress={() => setSayItem(null)} />
                </View>
                <ErrorMessage message={sayError ?? recorder.error} />
              </>
            ) : null}

            {notice ? <Text style={styles.help}>{notice}</Text> : null}
            {loop.stalled ? (
              <>
                <ErrorMessage message={loop.error ?? "Lost touch with the server."} />
                <Button title="Try again" icon="refresh" onPress={loop.retry} />
              </>
            ) : null}
          </View>
        </View>
      </View>
    </SafeAreaView>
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
  return { emotion: "happy", line: LOTL_LINES.arLook };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.wash },
  preview: { flex: 1, backgroundColor: "#000000", overflow: "hidden" },
  box: {
    position: "absolute",
    borderWidth: 2,
    borderColor: palette.lotlPink,
    borderRadius: 10,
  },
  boxTarget: { borderColor: palette.lotlTeal, borderWidth: 3 },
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
  panel: { padding: 12, gap: 10, backgroundColor: palette.wash },
  modes: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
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
  promptBody: { flex: 1, gap: 6 },
  huntWord: { fontFamily: fonts.black, fontSize: 26, color: palette.ink },
  hint: { fontFamily: fonts.semibold, fontSize: 15, color: palette.turquoiseDeep },
  help: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.muted },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
});
