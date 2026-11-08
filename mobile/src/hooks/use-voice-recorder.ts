import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useState } from "react";

/** AAC in MPEG-4 (the only good-quality Android option, ADR-005), mono to halve the upload. */
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1 };
const MAX_SECONDS = 15; // the server rejects longer recordings

/**
 * Tap to start, tap to stop. Returns the recording's file URI and the moment
 * recording stopped, which is the start of the measured round trip (NFR-PERF-01).
 */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 250);
  const [error, setError] = useState<string | null>(null);

  async function start(): Promise<boolean> {
    setError(null);
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setError("Microphone permission is needed for speaking practice.");
      return false;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record({ forDuration: MAX_SECONDS });
    return true;
  }

  async function stop(): Promise<{ uri: string; stoppedAt: number } | null> {
    await recorder.stop();
    const stoppedAt = Date.now();
    // Switch back to playback mode so replies play through the loudspeaker.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) {
      setError("Nothing was recorded. Please try again.");
      return null;
    }
    return { uri: recorder.uri, stoppedAt };
  }

  return {
    start,
    stop,
    isRecording: state.isRecording,
    seconds: Math.floor((state.durationMillis ?? 0) / 1000),
    error,
  };
}
