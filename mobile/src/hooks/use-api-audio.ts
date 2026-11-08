import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

import { authedAudio } from "@/lib/voice";

/** Play audio served by the Django API (the request carries the access token). */
export function useApiAudio() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);

  async function play(path: string) {
    player.replace(await authedAudio(path));
    player.play();
  }

  return { play, playing: status.playing };
}
