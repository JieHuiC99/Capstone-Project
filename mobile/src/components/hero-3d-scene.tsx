import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "react-native-reanimated";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  Vector3,
} from "three";

import { palette } from "@/theme";

/**
 * The web hero's 3D scene (ADR-026), loaded lazily by `hero-3d.web.tsx`: a glossy pink globe
 * wrapped in a shell of dots, two tilted orbit rings with a glowing bead each, on a soft platform.
 * Primitives only, no model files.
 *
 * Interaction: drag to spin, the globe leans toward the pointer while hovered, floats gently, and a
 * click sends a ripple ring across it and pops a greeting (via `onPop`). The greeting bubbles of the
 * wrapper ride on anchor points that turn with the globe: each frame they are projected to screen
 * and the bubble elements are moved there, fading out as they swing behind it. With reduced motion
 * the globe keeps a slow, steady turn (about a third of the normal speed) and can still be dragged;
 * the bobbing, leaning, orbiting beads and click ripples stand still. The canvas uses R3F's default
 * continuous frame loop (frameloop "always"), so the turn never stops between interactions.
 */

export type Hero3DSceneProps = {
  /** The wrapper's bubble elements (DOM nodes on web), one per anchor, positioned every frame. */
  bubbles?: { current: (HTMLElement | null)[] };
  /** Called once the scene has positioned the bubbles for the first time. */
  onReady?: () => void;
  /** Called on a click on the globe, with the hit point in canvas pixels. */
  onPop?: (x: number, y: number) => void;
};

/** Points spread evenly on a sphere (Fibonacci lattice): the "dotted map" look of a globe. */
function dottedShell(count: number, radius: number): BufferGeometry {
  const positions: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * i;
    positions.push(Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

/** Where each greeting bubble sits on the globe (longitude in radians, height): spread all round. */
const ANCHORS: [number, number][] = [
  [2.0, 0.62],
  [2.0 - Math.PI / 2, 0.22],
  [2.0 - Math.PI, -0.12],
  [2.0 - (3 * Math.PI) / 2, -0.4],
];
const ANCHOR_RADIUS = 1.28;

/** Bubble tail offset from the bubble's left edge (matches `bubbleTail` in hero-3d.web.tsx). */
const TAIL_X = 23;

/** Auto-rotation in radians per second: normal, and with the OS reduced-motion setting on. */
export const SPIN = 0.25;
export const SPIN_REDUCED = 0.08;

/** This frame's automatic turn: none while dragged; `delta` capped so a resumed tab doesn't jump. */
export function autoSpin(delta: number, dragging: boolean, reducedMotion: boolean): number {
  if (dragging) return 0;
  return Math.min(Math.max(delta, 0), 0.1) * (reducedMotion ? SPIN_REDUCED : SPIN);
}

const RIPPLES = 3;
const RIPPLE_LIFE = 0.9;
const HALO_LIFE = 1.1;

const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpC = new Vector3();
const tmpD = new Vector3();

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function Orbit({
  radius,
  tilt,
  speed,
  color,
  still,
}: {
  radius: number;
  tilt: [number, number, number];
  speed: number;
  color: string;
  still: boolean;
}) {
  const bead = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!bead.current) return;
    const t = still ? 0.8 : clock.getElapsedTime() * speed;
    bead.current.position.set(Math.cos(t) * radius, 0, Math.sin(t) * radius);
  });
  return (
    <group rotation={tilt}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.012, 8, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} />
      </mesh>
      <mesh ref={bead}>
        <sphereGeometry args={[0.07, 16, 12]} />
        <meshBasicMaterial color="#FFFFFF" />
      </mesh>
    </group>
  );
}

/** Pointer state shared by the canvas (pointer events) and the globe (each frame). */
type Drag = { active: boolean; hover: boolean; x: number; y: number; dx: number; dy: number };

function Globe({
  drag,
  bubbles,
  onReady,
  onPop,
}: { drag: { current: Drag } } & Hero3DSceneProps) {
  const still = useReducedMotion();
  const get = useThree((s) => s.get);
  const float = useRef<Group>(null);
  const lean = useRef<Group>(null);
  const tiltRef = useRef<Group>(null);
  const spin = useRef<Group>(null);
  const body = useRef<Group>(null);
  const anchors = useRef<(Group | null)[]>([]);
  const ripples = useRef<(Mesh | null)[]>([]);
  const halo = useRef<Mesh>(null);
  const fx = useRef({ ripple: [-99, -99, -99], next: 0, halo: -99, bounce: -99, ready: false });
  const shell = useMemo(() => dottedShell(900, 1.03), []);

  useEffect(() => {
    // Hand the canvas back its own cursor when the scene goes away.
    const el = get().gl.domElement;
    return () => {
      el.style.cursor = "";
    };
  }, [get]);

  useFrame((state, delta) => {
    const d = drag.current;
    const t = state.clock.getElapsedTime();
    const ease = 1 - Math.exp(-delta * 4);

    if (float.current) float.current.position.y = 0.55 + (still ? 0 : Math.sin(t * 1.1) * 0.07);

    if (lean.current) {
      // Lean the globe's face toward the pointer while it hovers over the hero.
      const on = d.hover && !d.active && !still;
      const ty = on ? state.pointer.x * 0.32 : 0;
      const tx = on ? -state.pointer.y * 0.22 : 0;
      lean.current.rotation.y += (ty - lean.current.rotation.y) * ease;
      lean.current.rotation.x += (tx - lean.current.rotation.x) * ease;
    }

    if (spin.current) {
      // Dragging turns the globe; when let go it keeps turning from where it was left. Reduced
      // motion keeps a slow, steady turn (no bobbing, leaning, ripples or orbiting beads).
      // `delta` is capped so a frame after a paused tab does not jump the globe round.
      spin.current.rotation.y += d.dx * 0.01 + autoSpin(delta, d.active, still);
    }
    if (tiltRef.current) {
      const x = tiltRef.current.rotation.x + d.dy * 0.006;
      tiltRef.current.rotation.x = Math.max(-0.5, Math.min(0.5, x));
    }
    d.dx = 0;
    d.dy = 0;

    // A short springy "boing" after a click.
    if (body.current) {
      const age = t - fx.current.bounce;
      const s = age < 1.2 ? 1 + 0.07 * Math.exp(-age * 5) * Math.cos(age * 18) : 1;
      body.current.scale.setScalar(s);
    }

    // Ripple rings spreading out from where the globe was clicked.
    ripples.current.forEach((mesh, i) => {
      if (!mesh) return;
      const k = (t - fx.current.ripple[i]) / RIPPLE_LIFE;
      mesh.visible = k >= 0 && k < 1;
      if (!mesh.visible) return;
      mesh.scale.setScalar(0.05 + k * 0.75);
      (mesh.material as MeshBasicMaterial).opacity = 0.95 * (1 - k) * (1 - k);
    });
    if (halo.current && spin.current) {
      const k = (t - fx.current.halo) / HALO_LIFE;
      halo.current.visible = k >= 0 && k < 1;
      if (halo.current.visible) {
        spin.current.getWorldPosition(halo.current.position);
        halo.current.quaternion.copy(state.camera.quaternion);
        halo.current.scale.setScalar(1.05 + k * 0.95);
        (halo.current.material as MeshBasicMaterial).opacity = 0.7 * (1 - k);
      }
    }

    // Move the greeting bubbles onto their anchors' screen positions.
    const els = bubbles?.current;
    if (!els || !spin.current) return;
    const center = spin.current.getWorldPosition(tmpA);
    const toCamera = tmpB.copy(state.camera.position).sub(center).normalize();
    const { width, height } = state.size;
    anchors.current.forEach((anchor, i) => {
      const el = els[i];
      if (!anchor || !el) return;
      const p = anchor.getWorldPosition(tmpC);
      // 1 = facing the viewer, below about -0.1 = behind the globe.
      const facing = tmpD.copy(p).sub(center).normalize().dot(toCamera);
      const alpha = clamp01((facing + 0.12) / 0.38);
      p.project(state.camera);
      const x = (p.x * 0.5 + 0.5) * width;
      // Never above the hero, whose card would cut the bubble off (short heroes on small laptops).
      const y = Math.max((-p.y * 0.5 + 0.5) * height, el.offsetHeight + 12);
      const scale = 0.82 + 0.18 * alpha;
      if (!fx.current.ready) {
        el.style.left = "0px";
        el.style.top = "0px";
        el.style.right = "auto";
        el.style.bottom = "auto";
        el.style.transformOrigin = `${TAIL_X}px 100%`;
        el.style.willChange = "transform, opacity";
      }
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-${TAIL_X}px, calc(-100% - 8px)) scale(${scale.toFixed(3)})`;
      el.style.opacity = alpha.toFixed(3);
      el.style.visibility = alpha < 0.01 ? "hidden" : "visible";
      el.style.zIndex = alpha > 0.5 ? "2" : "1";
    });
    if (!fx.current.ready) {
      fx.current.ready = true;
      onReady?.();
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // that was a drag, not a click
    e.stopPropagation();
    const { camera, size, clock } = get();
    const t = clock.getElapsedTime();
    if (!still) {
      const f = fx.current;
      const mesh = ripples.current[f.next];
      if (mesh && spin.current) {
        const center = spin.current.getWorldPosition(tmpA);
        const normal = tmpB.copy(e.point).sub(center).normalize();
        mesh.position.copy(e.point).addScaledVector(normal, 0.015);
        mesh.lookAt(tmpC.copy(mesh.position).add(normal));
        f.ripple[f.next] = t;
        f.next = (f.next + 1) % RIPPLES;
      }
      f.halo = t;
      f.bounce = t;
    }
    const p = tmpC.copy(e.point).project(camera);
    onPop?.((p.x * 0.5 + 0.5) * size.width, (-p.y * 0.5 + 0.5) * size.height);
  };

  return (
    <>
      <group position={[0, 0.55, 0]} ref={float}>
        <group ref={lean}>
          <group ref={tiltRef}>
            <group ref={spin}>
              <group ref={body}>
                <mesh
                  onClick={onClick}
                  onPointerOver={() => {
                    get().gl.domElement.style.cursor = "pointer";
                  }}
                  onPointerOut={() => {
                    get().gl.domElement.style.cursor = "";
                  }}
                >
                  <sphereGeometry args={[1, 64, 48]} />
                  <meshPhysicalMaterial
                    color="#F7A1BC"
                    emissive={palette.rose}
                    emissiveIntensity={0.32}
                    roughness={0.25}
                    metalness={0.05}
                    clearcoat={1}
                    clearcoatRoughness={0.2}
                  />
                </mesh>
                <points geometry={shell}>
                  <pointsMaterial
                    color="#FFFFFF"
                    size={0.028}
                    sizeAttenuation
                    transparent
                    opacity={0.9}
                  />
                </points>
              </group>
              {ANCHORS.map(([lon, y], i) => (
                <group
                  key={lon}
                  position={[Math.cos(lon) * ANCHOR_RADIUS, y, Math.sin(lon) * ANCHOR_RADIUS]}
                  ref={(g) => {
                    anchors.current[i] = g;
                  }}
                />
              ))}
            </group>
            <Orbit radius={1.45} tilt={[0.35, 0, -0.25]} speed={0.6} color={palette.rose} still={still} />
            <Orbit
              radius={1.7}
              tilt={[-0.25, 0, 0.4]}
              speed={-0.4}
              color={palette.lotlCoral}
              still={still}
            />
          </group>
        </group>
      </group>
      {Array.from({ length: RIPPLES }, (_, i) => (
        <mesh
          key={i}
          visible={false}
          ref={(m) => {
            ripples.current[i] = m;
          }}
        >
          <ringGeometry args={[0.82, 1, 48]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0} depthWrite={false} side={DoubleSide} />
        </mesh>
      ))}
      <mesh ref={halo} visible={false}>
        <ringGeometry args={[0.97, 1, 96]} />
        <meshBasicMaterial color={palette.lotlCoral} transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

function Platform() {
  return (
    <group position={[0, -0.85, 0]}>
      <mesh>
        <cylinderGeometry args={[1.35, 1.5, 0.22, 64]} />
        <meshStandardMaterial color="#FBE3EB" roughness={0.6} />
      </mesh>
      {/* a glowing rim on top of the platform */}
      <mesh position={[0, 0.115, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.2, 0.02, 8, 96]} />
        <meshBasicMaterial color={palette.lotlCoral} />
      </mesh>
      <mesh position={[0, -0.2, 0]}>
        <cylinderGeometry args={[1.55, 1.6, 0.18, 64]} />
        <meshStandardMaterial color="#F7CBD8" roughness={0.7} />
      </mesh>
    </group>
  );
}

export default function Hero3DScene({ bubbles, onReady, onPop }: Hero3DSceneProps) {
  const drag = useRef<Drag>({ active: false, hover: false, x: 0, y: 0, dx: 0, dy: 0 });
  return (
    <Canvas
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, cursor: "grab", touchAction: "pan-y" }}
      onPointerDown={(e) => {
        drag.current = { ...drag.current, active: true, x: e.clientX, y: e.clientY };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        d.hover = true;
        if (!d.active) return;
        d.dx += e.clientX - d.x;
        d.dy += e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
      }}
      onPointerUp={() => {
        drag.current.active = false;
      }}
      onPointerCancel={() => {
        // A touch taken over by page scrolling: let go, so the globe keeps turning.
        drag.current.active = false;
      }}
      onPointerLeave={() => {
        drag.current.active = false;
        drag.current.hover = false;
      }}
      frameloop="always"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      camera={{ position: [0, 0.3, 5.6], fov: 38 }}
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <pointLight position={[-3, 1, 2]} intensity={18} color={palette.lotlCoral} />
      <pointLight position={[2.5, -1, 2]} intensity={10} color={palette.turquoiseLight} />
      <Globe drag={drag} bubbles={bubbles} onReady={onReady} onPop={onPop} />
      <Platform />
    </Canvas>
  );
}
