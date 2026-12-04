import { useEffect, useRef, type ComponentRef } from "react";
import {
  Animated,
  Platform,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";

import { LOOK_SENSITIVITY, type CafeInput } from "./input";

/**
 * One full-screen touch layer over the 3D view. React Native allows a single responder at a
 * time, so instead of a separate joystick and look pad this layer tracks every finger itself:
 * a finger that lands near the joystick (bottom left) walks, any other finger drags to look,
 * and a short tap is passed on as a pick at that point (to show an object's word). With a
 * mouse on web, drag looks and click picks; WASD walks (see useKeyboardWalk).
 */

const STICK_RADIUS = 52; // px the knob can travel
const STICK_ZONE = 110; // px from the stick centre that counts as grabbing it
const TAP_MOVE = 10; // px
const TAP_MS = 350;

type Finger = {
  kind: "stick" | "look";
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  localX: number;
  localY: number;
  startedAt: number;
};

type Props = {
  input: CafeInput;
  onTap: (x: number, y: number, width: number, height: number) => void;
  /** Web: the mouse moved to (x, y) in this layer, or left it (null). */
  onPointer?: (point: { x: number; y: number } | null) => void;
  /** Web: a pointer cursor over things that can be clicked. */
  cursor?: "pointer" | "grab";
};

type TouchLike = { identifier: number | string; pageX: number; pageY: number; locationX: number; locationY: number };

export function TouchControls({ input, onTap, onPointer, cursor = "grab" }: Props) {
  const fingers = useRef(new Map<string, Finger>());
  const layer = useRef<ComponentRef<typeof View>>(null);
  const pointerCallback = useRef(onPointer);
  pointerCallback.current = onPointer;

  // Web: follow the mouse (not touches) so the scene can light up what is under it.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = layer.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const dragging = fingers.current.size > 0;
      input.hover = dragging ? null : { x: (x / r.width) * 2 - 1, y: -((y / r.height) * 2 - 1) };
      pointerCallback.current?.(dragging ? null : { x, y });
    };
    const leave = () => {
      input.hover = null;
      pointerCallback.current?.(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      leave();
    };
  }, [input]);
  const size = useRef({ width: 1, height: 1 });
  const knob = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  // The stick's centre, in this layer's own coordinates.
  const stickCentre = () => ({
    x: 36 + STICK_RADIUS + 18,
    y: size.current.height - 36 - STICK_RADIUS - 18,
  });

  const onLayout = (e: LayoutChangeEvent) => {
    size.current.width = e.nativeEvent.layout.width;
    size.current.height = e.nativeEvent.layout.height;
  };

  /** Where a finger is now, in this layer's coordinates: where it landed plus how far it moved. */
  const localOf = (f: Finger, t: TouchLike) => ({
    x: f.localX + (t.pageX - f.startX),
    y: f.localY + (t.pageY - f.startY),
  });

  const touchesOf = (e: GestureResponderEvent): TouchLike[] => {
    const list = e.nativeEvent.touches as unknown as TouchLike[] | undefined;
    if (list) return Array.from(list); // empty once the last finger lifts
    // no touches list at all: the event itself is the pointer
    const n = e.nativeEvent as unknown as TouchLike;
    return [{ ...n, identifier: "mouse" }];
  };

  const setStick = (dx: number, dy: number) => {
    const length = Math.hypot(dx, dy);
    const k = length > STICK_RADIUS ? STICK_RADIUS / length : 1;
    knob.setValue({ x: dx * k, y: dy * k });
    input.stick.x = (dx * k) / STICK_RADIUS;
    input.stick.y = (-dy * k) / STICK_RADIUS;
  };

  const sync = (e: GestureResponderEvent) => {
    const now = Date.now();
    const seen = new Set<string>();
    for (const t of touchesOf(e)) {
      const id = String(t.identifier);
      seen.add(id);
      let f = fingers.current.get(id);
      if (!f) {
        const c = stickCentre();
        const nearStick = Math.hypot(t.locationX - c.x, t.locationY - c.y) < STICK_ZONE;
        const stickTaken = [...fingers.current.values()].some((g) => g.kind === "stick");
        f = {
          kind: nearStick && !stickTaken ? "stick" : "look",
          startX: t.pageX,
          startY: t.pageY,
          lastX: t.pageX,
          lastY: t.pageY,
          localX: t.locationX,
          localY: t.locationY,
          startedAt: now,
        };
        fingers.current.set(id, f);
      }
      if (f.kind === "stick") {
        const c = stickCentre();
        const p = localOf(f, t);
        setStick(p.x - c.x, p.y - c.y);
      } else {
        input.look.yaw -= (t.pageX - f.lastX) * LOOK_SENSITIVITY;
        input.look.pitch -= (t.pageY - f.lastY) * LOOK_SENSITIVITY;
      }
      f.lastX = t.pageX;
      f.lastY = t.pageY;
    }
    return seen;
  };

  const finish = (id: string, f: Finger) => {
    fingers.current.delete(id);
    if (f.kind === "stick") {
      setStick(0, 0);
      return;
    }
    const moved = Math.hypot(f.lastX - f.startX, f.lastY - f.startY);
    if (moved < TAP_MOVE && Date.now() - f.startedAt < TAP_MS) {
      onTap(f.localX, f.localY, size.current.width, size.current.height);
    }
  };

  const onMove = (e: GestureResponderEvent) => {
    const seen = sync(e);
    // a finger lifted while others stay down
    for (const [id, f] of fingers.current) if (!seen.has(id)) finish(id, f);
  };

  const onRelease = (e: GestureResponderEvent) => {
    const last = e.nativeEvent as unknown as TouchLike;
    for (const [id, f] of fingers.current) {
      if (id === "mouse" || fingers.current.size === 1) {
        f.lastX = last.pageX ?? f.lastX;
        f.lastY = last.pageY ?? f.lastY;
      }
      finish(id, f);
    }
  };

  return (
    <View
      ref={layer}
      style={[StyleSheet.absoluteFill, Platform.OS === "web" && ({ cursor } as unknown as ViewStyle)]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => void sync(e)}
      onResponderStart={(e) => void sync(e)}
      onResponderMove={onMove}
      onResponderEnd={onMove}
      onResponderRelease={onRelease}
      onResponderTerminate={onRelease}
      testID="cafe-touch"
    >
      <View style={styles.stickBase} pointerEvents="none" accessibilityElementsHidden>
        <Animated.View style={[styles.knob, { transform: knob.getTranslateTransform() }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stickBase: {
    position: "absolute",
    left: 36,
    bottom: 36,
    width: (STICK_RADIUS + 18) * 2,
    height: (STICK_RADIUS + 18) * 2,
    borderRadius: STICK_RADIUS + 18,
    backgroundColor: "rgba(255,255,255,0.28)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  knob: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(255,255,255,0.9)",
  },
});
