/**
 * On-device live AR (ADR-030) runs only in a browser (live-ar.web.tsx). On a phone app the camera
 * screen keeps the server detector, so this stub never renders anything.
 */
export type LiveArProps = { topInset: number; onUnavailable: (reason: string) => void };

export const LIVE_AR_SUPPORTED = false;

export function LiveAr(_props: LiveArProps) {
  return null;
}
