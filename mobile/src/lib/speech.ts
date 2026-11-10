import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";

/**
 * Spoken Japanese using the phone's own text-to-speech (FR-VOICE-02, ADR-006).
 * Runs entirely on the device: no server, no download, works in Expo Go.
 */
const RATE_KEY = "speech.rate.v1";
export const SPEECH_RATES = [
  { value: 0.7, label: "Slow" },
  { value: 0.9, label: "Normal" },
  { value: 1.1, label: "Fast" },
] as const;
const DEFAULT_RATE = 0.9;

let cachedRate: number | null = null;

export async function speechRate(): Promise<number> {
  if (cachedRate !== null) return cachedRate;
  try {
    const stored = await AsyncStorage.getItem(RATE_KEY);
    cachedRate = stored ? Number(stored) : DEFAULT_RATE;
  } catch {
    cachedRate = DEFAULT_RATE;
  }
  return cachedRate;
}

export async function setSpeechRate(rate: number) {
  cachedRate = rate;
  await AsyncStorage.setItem(RATE_KEY, String(rate)).catch(() => undefined);
}

/** Speak Japanese text, interrupting anything already being spoken. */
export async function speakJapanese(text: string, onDone?: () => void) {
  await Speech.stop();
  Speech.speak(text, {
    language: "ja-JP",
    rate: await speechRate(),
    onDone,
    onStopped: onDone,
    onError: onDone,
  });
}

export const stopSpeaking = () => Speech.stop();

/** Whether the phone has a Japanese voice installed (shown as a hint if not). */
export async function hasJapaneseVoice(): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.length === 0 || voices.some((v) => v.language.toLowerCase().startsWith("ja"));
  } catch {
    return true; // unknown: let the attempt to speak decide
  }
}
