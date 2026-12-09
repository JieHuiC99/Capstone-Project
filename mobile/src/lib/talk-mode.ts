/** Talk with Lotl's two ways to answer (9 Dec: chat and speaking practice are one feature). */
export type TalkMode = "voice" | "type";

/** Where the learner's last choice is remembered on this device. */
export const MODE_KEY = "lotl.talk-mode";

/** Pure helper (tested): the mode to open in, from the link first, then the learner's last choice. */
export function initialMode(param: string | undefined, saved: string | null): TalkMode {
  if (param === "voice" || param === "type") return param;
  return saved === "voice" ? "voice" : "type";
}
