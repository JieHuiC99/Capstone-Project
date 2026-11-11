import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";

/**
 * Spoken Japanese using the phone's own text-to-speech (FR-VOICE-02, ADR-006).
 * Runs entirely on the device: no server, no download, works in Expo Go.
 *
 * Phone test 11 Nov: asking only for language "ja-JP" let Android fall back to its default
 * English voice, so kana were read with English sounds. A Japanese voice is now chosen
 * explicitly, and if the phone has none, nothing is spoken (never English).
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

type VoiceLike = { identifier: string; language: string; quality?: string; name?: string };

const isJapanese = (v: VoiceLike) => v.language.toLowerCase().replace("_", "-").startsWith("ja");
const isNetwork = (v: VoiceLike) => /network/i.test(v.identifier) || /network/i.test(v.name ?? "");

/**
 * The best Japanese voice: on-device (works offline, no delay) before network voices, then
 * Enhanced quality. Null when the phone has no Japanese voice installed.
 */
export function chooseJapaneseVoice(voices: VoiceLike[]): VoiceLike | null {
  const japanese = voices.filter(isJapanese);
  if (!japanese.length) return null;
  const score = (v: VoiceLike) => (isNetwork(v) ? 0 : 2) + (v.quality === "Enhanced" ? 1 : 0);
  return [...japanese].sort((a, b) => score(b) - score(a))[0];
}

export type VoiceStatus = "ok" | "missing" | "unknown";

let voicePromise: Promise<{ status: VoiceStatus; identifier?: string }> | null = null;

/** Looks the voices up once per app run (the list can be empty until the engine starts). */
function japaneseVoice() {
  voicePromise ??= Speech.getAvailableVoicesAsync()
    .then((voices) => {
      if (!voices.length) {
        voicePromise = null; // engine not ready yet: ask again next time
        return { status: "unknown" as const };
      }
      const voice = chooseJapaneseVoice(voices);
      return voice ? { status: "ok" as const, identifier: voice.identifier } : { status: "missing" as const };
    })
    .catch(() => {
      voicePromise = null;
      return { status: "unknown" as const };
    });
  return voicePromise;
}

/** Whether the phone can speak Japanese (drives the "install a Japanese voice" notice). */
export async function japaneseVoiceStatus(): Promise<VoiceStatus> {
  return (await japaneseVoice()).status;
}

/** Forget the cached voice (after the learner installs one and taps "Test voice"). */
export function resetVoiceCache() {
  voicePromise = null;
}

/**
 * Speak Japanese text, interrupting anything already being spoken. Resolves false (and says
 * nothing) when the phone has no Japanese voice, so learners never hear English sounds.
 */
export async function speakJapanese(text: string, onDone?: () => void): Promise<boolean> {
  await Speech.stop();
  const voice = await japaneseVoice();
  if (voice.status === "missing") {
    onDone?.();
    return false;
  }
  Speech.speak(text, {
    language: "ja-JP",
    ...(voice.identifier ? { voice: voice.identifier } : {}),
    rate: await speechRate(),
    onDone,
    onStopped: onDone,
    onError: onDone,
  });
  return true;
}

export const stopSpeaking = () => Speech.stop();

/** Kept for existing callers: true unless the phone definitely has no Japanese voice. */
export async function hasJapaneseVoice(): Promise<boolean> {
  return (await japaneseVoiceStatus()) !== "missing";
}
