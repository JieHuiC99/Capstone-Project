import { useEffect } from "react";
import { Platform } from "react-native";

/** The class on <html> that turns off the laptop 90 % zoom (see app/+html.tsx). */
export const FULL_SCALE_CLASS = "lotl-full-scale";

let holders = 0;

/**
 * Web only: switch off the laptop-wide `html { zoom: 0.9 }` (ADR-026) while a full-screen 3D
 * world is open. CSS zoom on the page shrinks the world's box to 90 % of the window, and the
 * canvas then measures itself (getBoundingClientRect) in zoomed pixels while pointer events
 * arrive in unzoomed ones, so the scene neither fills the screen nor lines up with the mouse.
 * Counted, so two worlds mounted during a transition do not switch the zoom back too early.
 */
export function useFullScalePage(active = true) {
  useEffect(() => {
    if (!active || Platform.OS !== "web" || typeof document === "undefined") return;
    holders += 1;
    document.documentElement.classList.add(FULL_SCALE_CLASS);
    return () => {
      holders -= 1;
      if (holders === 0) document.documentElement.classList.remove(FULL_SCALE_CLASS);
    };
  }, [active]);
}
