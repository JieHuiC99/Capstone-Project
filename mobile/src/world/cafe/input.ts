import { useEffect } from "react";
import { Platform } from "react-native";

/**
 * Walking and looking input, shared by the on-screen controls and the render loop. It is a
 * plain mutable object rather than React state, so holding the stick never re-renders.
 */
export type CafeInput = {
  stick: { x: number; y: number }; // joystick: x right, y forward, each -1..1
  keys: { x: number; y: number }; // keyboard (web)
  look: { yaw: number; pitch: number }; // radians accumulated since the last frame
  paused: boolean; // a conversation sheet is open: no walking
  /** Web: where the mouse is over the 3D view, in -1..1 view coordinates; null when it is off it. */
  hover: { x: number; y: number } | null;
  /** Touch screens: a just-tapped object to flash, set by the HUD and cleared by the scene. */
  flash: { x: number; y: number } | null;
};

export function createInput(): CafeInput {
  return {
    stick: { x: 0, y: 0 },
    keys: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
    paused: false,
    hover: null,
    flash: null,
  };
}

/** Radians of turn per pixel dragged. */
export const LOOK_SENSITIVITY = 0.006;

const KEY_DIRECTIONS: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};
const TURN_KEYS: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, KeyQ: 1, KeyE: -1 };

function typingInField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

/**
 * Web only: WASD walks, arrow keys walk and turn, Q/E turn. Keys typed into a text field
 * (the roleplay or drill answer box) are left alone.
 */
export function useKeyboardWalk(input: CafeInput, enabled: boolean) {
  useEffect(() => {
    if (Platform.OS !== "web" || !enabled || typeof window === "undefined") return;
    const held = new Set<string>();
    let turning = 0;
    let frame = 0;
    let last = performance.now();

    const update = () => {
      let x = 0;
      let y = 0;
      turning = 0;
      for (const code of held) {
        const dir = KEY_DIRECTIONS[code];
        if (dir) {
          x += dir[0];
          y += dir[1];
        }
        turning += TURN_KEYS[code] ?? 0;
      }
      input.keys.x = Math.max(-1, Math.min(1, x));
      input.keys.y = Math.max(-1, Math.min(1, y));
    };
    const turnLoop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (turning) input.look.yaw += turning * 1.8 * dt;
      frame = requestAnimationFrame(turnLoop);
    };
    const down = (e: KeyboardEvent) => {
      if (typingInField(e.target)) return;
      if (!(e.code in KEY_DIRECTIONS) && !(e.code in TURN_KEYS)) return;
      e.preventDefault();
      held.add(e.code);
      update();
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.code);
      update();
    };
    const clear = () => {
      held.clear();
      update();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    frame = requestAnimationFrame(turnLoop);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      cancelAnimationFrame(frame);
      clear();
    };
  }, [input, enabled]);
}
