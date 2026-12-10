import { useEffect, useState } from "react";

import { apiFetch } from "./api";

/** What this server offers (GET /api/features/, ADR-006). */
export type Features = {
  speech_input: boolean; // Whisper speech recognition on the server
  server_speech: boolean; // Piper audio from the server (otherwise the phone speaks)
  dialogue_model: string;
  free_text_scoring: string;
  ar: boolean; // camera AR (ADR-016): the server runs the object detector
  ar_say_languages: string[]; // languages whose "Say it" mode can score speech
  ar_live_labels?: boolean; // false (hosted demo): label only when the learner taps Scan (ADR-025)
  ar_on_device?: boolean; // the web app labels objects in the browser itself (ADR-030)
  speech_languages?: string[]; // languages the server can transcribe (missing: all)
  live_rooms: boolean; // live rooms for two people (ADR-020)
  live_hint_seconds: number;
  /** False until the server answered: screens wait before saying something is unavailable. */
  loaded?: boolean;
};

const OFF: Features = {
  speech_input: false,
  server_speech: false,
  dialogue_model: "",
  free_text_scoring: "",
  ar: false,
  ar_say_languages: [],
  live_rooms: false,
  live_hint_seconds: 20,
};

/** Whether the microphone can be offered for `language` (older servers send no list). */
export function canSpeak(features: Features, language: string): boolean {
  return features.speech_input && (features.speech_languages?.includes(language) ?? true);
}

let cached: Promise<Features> | null = null;
let known: Features | null = null; // the last answer, so later screens start with it

/** Fetched once per app run; anything unknown counts as switched off. */
export function getFeatures(): Promise<Features> {
  cached ??= apiFetch<Features>("/api/features/")
    .then((f) => (known = { ...f, loaded: true }))
    .catch(() => {
      cached = null; // retry next time
      return { ...OFF, loaded: true };
    });
  return cached;
}

export function useFeatures(): Features {
  const [features, setFeatures] = useState<Features>(known ?? OFF);
  useEffect(() => {
    let active = true;
    void getFeatures().then((f) => active && setFeatures(f));
    return () => {
      active = false;
    };
  }, []);
  return features;
}

