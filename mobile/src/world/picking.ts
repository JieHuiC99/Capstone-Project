import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Box3, Raycaster, Vector2, Vector3, type Object3D } from "three";

import { pulseSoftGlow, setGlow, tappableRoot } from "./cafe/highlight";
import type { CafeInput } from "./cafe/input";
import type { Point } from "./cafe/layout";

/**
 * Tapping and highlighting in a 3D world (the café and the street share it). A tap is a
 * raycast from the camera through the tapped point, so it works the same with a mouse on web
 * and a finger on Android. On web the thing under the mouse glows; on touch screens a tapped
 * thing flashes and the word-teaching things within reach pulse softly.
 */

type Options<P> = {
  input: CafeInput;
  touch: boolean;
  onHover?: (pick: P | null) => void;
  staticScene: boolean;
  player: MutableRefObject<Point>;
  pickRef: MutableRefObject<((nx: number, ny: number) => P | null) | null>;
  onFirstFrame?: () => void;
  /** What a tappable root means in this world (its word, NPC or door). */
  pickOf: (root: Object3D) => P;
  /** Metres: nothing further away can be tapped. */
  pickDistance?: number;
  /** Metres: word-teaching things this close pulse on touch screens. */
  pulseRange?: number;
};

/** Every word-teaching object (not NPCs or doors) with its centre, for the touch pulse. */
function wordObjects(scene: Object3D) {
  const found: { root: Object3D; centre: Vector3 }[] = [];
  scene.traverse((o) => {
    if (!o.userData.word || tappableRoot(o.parent) !== null) return; // outermost only
    found.push({ root: o, centre: new Box3().setFromObject(o).getCenter(new Vector3()) });
  });
  return found;
}

export function useWorldPicking<P>({
  input,
  touch,
  onHover,
  staticScene,
  player,
  pickRef,
  onFirstFrame,
  pickOf,
  pickDistance = 7,
  pulseRange = 2.5,
}: Options<P>) {
  const { camera, scene } = useThree();
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);

  /** The tappable thing under a point of the view (-1..1 each way), within reach. */
  const objectAt = useMemo(
    () => (nx: number, ny: number) => {
      pointer.set(nx, ny);
      raycaster.setFromCamera(pointer, camera);
      raycaster.far = pickDistance;
      const [hit] = raycaster.intersectObjects(scene.children, true);
      return tappableRoot(hit?.object ?? null);
    },
    [camera, scene, raycaster, pointer, pickDistance],
  );

  useLayoutEffect(() => {
    pickRef.current = (nx, ny) => {
      const root = objectAt(nx, ny);
      return root ? pickOf(root) : null;
    };
    return () => {
      pickRef.current = null;
    };
  }, [objectAt, pickRef, pickOf]);

  const first = useRef(false);
  const glow = useRef({
    frame: 0,
    time: 0,
    hovered: null as Object3D | null,
    flashed: null as { root: Object3D; until: number } | null,
    nearby: [] as { root: Object3D; centre: Vector3 }[],
  });

  useFrame((_, delta) => {
    if (!first.current) {
      first.current = true;
      onFirstFrame?.();
    }
    const g = glow.current;
    g.frame += 1;
    g.time += Math.min(delta, 0.1);

    if (!touch) {
      // Web: the thing under the mouse glows (checked every few frames; the view moves too).
      if (g.frame % 3 !== 0) return;
      const root = input.hover && !input.paused ? objectAt(input.hover.x, input.hover.y) : null;
      if (root === g.hovered) return;
      if (g.hovered) setGlow(g.hovered, "off");
      if (root) setGlow(root, "strong");
      g.hovered = root;
      onHover?.(root ? pickOf(root) : null);
      return;
    }

    // Touch: a tapped thing flashes, and things within reach pulse softly.
    if (input.flash) {
      const root = objectAt(input.flash.x, input.flash.y);
      input.flash = null;
      if (g.flashed) setGlow(g.flashed.root, "off");
      g.flashed = root ? { root, until: g.time + 0.6 } : null;
      if (root) setGlow(root, "strong");
    }
    if (g.flashed && g.time > g.flashed.until) {
      setGlow(g.flashed.root, "off");
      g.flashed = null;
    }
    if (staticScene) return;
    if (g.frame % 120 === 1) g.nearby = wordObjects(scene);
    if (g.frame % 10 === 0) {
      const p = player.current;
      for (const { root, centre } of g.nearby) {
        if (root === g.flashed?.root) continue;
        const close = Math.hypot(centre.x - p.x, centre.z - p.z) < pulseRange;
        setGlow(root, close && !input.paused ? "soft" : "off");
      }
    }
    pulseSoftGlow(g.time);
  });
}
