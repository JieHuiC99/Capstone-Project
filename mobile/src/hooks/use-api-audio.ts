import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useRef } from "react";

import { releaseUri } from "@/lib/upload";
import { authedAudio } from "@/lib/voice";

/**
 * Play audio served by the Django API (the request carries the access token). In the web build
 * the audio arrives as an object URL, which is released when the next clip replaces it.
 */
export function useApiAudio() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const current = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (current.current) releaseUri(current.current);
    },
    [],
  );

  async function play(path: string) {
    const source = await authedAudio(path);
    if (current.current) releaseUri(current.current);
    current.current = source.uri;
    player.replace(source);
    player.play();
  }

  return { play, playing: status.playing };
}
