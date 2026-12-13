import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import { Platform } from "react-native";
import { CircleGeometry, Group, MeshBasicMaterial, type Object3D } from "three";

import type { Point } from "../cafe/layout";
import { STREET_NPCS } from "./layout";
import type { ItemKey } from "./items";

/**
 * Street life and shadows (13 Dec): people walking by, a cyclist, soft shadows under everyone,
 * and the item in the learner's hand. Plain shapes, nothing to download, and nothing here can be
 * tapped, so picking is unchanged.
 */

/** Laptops (fine pointer) draw real sun shadows; phones keep the cheaper soft blobs only. */
export const REAL_SHADOWS =
  Platform.OS === "web" && typeof matchMedia === "function" && !matchMedia("(pointer: coarse)").matches;

const noRaycast = () => undefined;
const BLOB = new CircleGeometry(0.34, 20);
const BLOB_MATERIAL = new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.22, depthWrite: false });

function Blob({ scale = 1 }: { scale?: number }) {
  return <mesh geometry={BLOB} material={BLOB_MATERIAL} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} scale={scale} raycast={noRaycast} />;
}

/** Soft shadows under the people who stand on the street. */
export function StandingShadows() {
  return (
    <>
      {STREET_NPCS.map((npc) => (
        <group key={npc.id} position={[npc.x, 0, npc.z]}>
          <Blob scale={npc.id === "lotl" ? 1.1 : 1} />
        </group>
      ))}
    </>
  );
}

type Walker = { lane: number; from: number; to: number; speed: number; offset: number; coat: string; trousers: string; skin: string; bike?: boolean };

/** Lanes stay clear of the standing people, the café door and the things on the pavement. */
export const WALKERS: Walker[] = [
  { lane: 1.8, from: -14, to: 13, speed: 1.15, offset: 0, coat: "#3E5C76", trousers: "#2B2B33", skin: "#F1C9A5" },
  { lane: -1.6, from: -14, to: 13, speed: 1.0, offset: 11, coat: "#C96F53", trousers: "#4A4A55", skin: "#E0B08A" },
  { lane: -0.4, from: -14, to: 13, speed: 3.2, offset: 5, coat: "#F2F2F2", trousers: "#2F3B52", skin: "#F3D2B3", bike: true },
];

/** Pure helper (tested): where a walker is along the street at time t, walking there and back. */
export function walkerAt(w: Walker, t: number): { x: number; dir: 1 | -1 } {
  const span = w.to - w.from;
  const d = (w.offset + t * w.speed) % (2 * span);
  return d < span ? { x: w.from + d, dir: 1 } : { x: w.to - (d - span), dir: -1 };
}

function Figure({ walker, legs }: { walker: Walker; legs: MutableRefObject<(Object3D | null)[]> }) {
  const seated = walker.bike;
  return (
    <group position={[0, seated ? 0.35 : 0, 0]}>
      {[-0.09, 0.09].map((z, i) => (
        <group key={z} position={[0, 0.8, z]} ref={(o) => void (legs.current[i] = o)}>
          <mesh position={[0, -0.4, 0]} castShadow raycast={noRaycast}>
            <boxGeometry args={[0.13, 0.8, 0.13]} />
            <meshLambertMaterial color={walker.trousers} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 1.12, 0]} castShadow raycast={noRaycast}>
        <boxGeometry args={[0.26, 0.62, 0.4]} />
        <meshLambertMaterial color={walker.coat} />
      </mesh>
      <mesh position={[0, 1.58, 0]} castShadow raycast={noRaycast}>
        <sphereGeometry args={[0.15, 14, 10]} />
        <meshLambertMaterial color={walker.skin} />
      </mesh>
    </group>
  );
}

function Bike() {
  return (
    <group>
      {[-0.52, 0.52].map((x) => (
        <mesh key={x} position={[x, 0.33, 0]} castShadow raycast={noRaycast}>
          <torusGeometry args={[0.31, 0.035, 6, 20]} />
          <meshLambertMaterial color="#222222" />
        </mesh>
      ))}
      <mesh position={[0, 0.62, 0]} rotation={[0, 0, 0.1]} castShadow raycast={noRaycast}>
        <boxGeometry args={[1.0, 0.06, 0.06]} />
        <meshLambertMaterial color="#D1495B" />
      </mesh>
      <mesh position={[0.45, 0.95, 0]} raycast={noRaycast}>
        <boxGeometry args={[0.05, 0.05, 0.5]} />
        <meshLambertMaterial color="#333333" />
      </mesh>
    </group>
  );
}

/** People walking up and down, and a cyclist; each waits if the learner is in the way. */
export function Passersby({ player, staticScene }: { player: MutableRefObject<Point>; staticScene: boolean }) {
  const groups = useRef<(Group | null)[]>([]);
  const legs = useRef(WALKERS.map(() => ({ current: [] as (Object3D | null)[] })));
  const clock = useRef(WALKERS.map(() => 0));

  useFrame((_, raw) => {
    const delta = Math.min(raw, 0.1);
    WALKERS.forEach((w, i) => {
      const g = groups.current[i];
      if (!g) return;
      const here = walkerAt(w, clock.current[i]);
      const ahead = (player.current.x - here.x) * here.dir;
      const blocked = Math.abs(player.current.z - w.lane) < 0.9 && ahead > 0 && ahead < (w.bike ? 2.4 : 1.4);
      if (!staticScene && !blocked) clock.current[i] += delta;
      const now = walkerAt(w, clock.current[i]);
      g.position.set(now.x, 0, w.lane);
      g.rotation.y = now.dir > 0 ? 0 : Math.PI;
      const swing = staticScene || blocked || w.bike ? 0 : Math.sin(clock.current[i] * w.speed * 5.2) * 0.45;
      const [a, b] = legs.current[i].current;
      if (a) a.rotation.z = swing;
      if (b) b.rotation.z = -swing;
    });
  });

  return (
    <>
      {WALKERS.map((w, i) => (
        <group key={i} ref={(g) => void (groups.current[i] = g)}>
          {w.bike ? <Bike /> : null}
          <Figure walker={w} legs={legs.current[i]} />
          <Blob scale={w.bike ? 1.6 : 1} />
        </group>
      ))}
    </>
  );
}

/** The low afternoon sun; on laptops it casts real shadows over the whole street. */
export function Sun() {
  return (
    <directionalLight
      position={[-12, 10, 7]}
      intensity={1.55}
      color="#FFE0B8"
      castShadow={REAL_SHADOWS}
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0006}
      shadow-normalBias={0.03}
      shadow-camera-left={-26}
      shadow-camera-right={26}
      shadow-camera-top={16}
      shadow-camera-bottom={-16}
      shadow-camera-near={1}
      shadow-camera-far={50}
    />
  );
}

const HAND = { x: 0.3, y: -0.27, z: -0.6 };

/** The hotbar item in the learner's right hand, drawn on top so it never sinks into a wall. */
export function HeldItem({ item }: { item: ItemKey | null }) {
  const { camera } = useThree();
  const group = useRef<Group>(null);
  const shape = useMemo(() => (item ? <ItemShape item={item} /> : null), [item]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);
    g.translateX(HAND.x);
    g.translateY(HAND.y);
    g.translateZ(HAND.z);
  });

  if (!shape) return null;
  return (
    <group ref={group} renderOrder={10}>
      {shape}
    </group>
  );
}

function Part({ args, color, position = [0, 0, 0], rotation = [0, 0, 0], kind = "box" }: {
  args: number[];
  color: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  kind?: "box" | "cylinder" | "cone" | "torus";
}) {
  return (
    <mesh position={position} rotation={rotation} renderOrder={10} raycast={noRaycast}>
      {kind === "box" ? <boxGeometry args={args as never} /> : null}
      {kind === "cylinder" ? <cylinderGeometry args={args as never} /> : null}
      {kind === "cone" ? <coneGeometry args={args as never} /> : null}
      {kind === "torus" ? <torusGeometry args={args as never} /> : null}
      <meshLambertMaterial color={color} depthTest={false} />
    </mesh>
  );
}

function ItemShape({ item }: { item: ItemKey }) {
  switch (item) {
    case "wallet":
      return (
        <group rotation={[0.5, -0.4, 0.1]}>
          <Part args={[0.16, 0.1, 0.03]} color="#7A4B2A" />
          <Part args={[0.16, 0.02, 0.031]} color="#5C361D" position={[0, 0.03, 0.001]} />
        </group>
      );
    case "phone":
      return (
        <group rotation={[0.35, -0.3, 0]}>
          <Part args={[0.08, 0.16, 0.012]} color="#1E1F24" />
          <Part args={[0.07, 0.145, 0.002]} color="#6FB7E9" position={[0, 0, 0.007]} />
        </group>
      );
    case "umbrella":
      return (
        <group position={[0.06, 0.0, 0]} rotation={[0.25, 0, -0.15]} scale={0.45}>
          <Part kind="cylinder" args={[0.008, 0.008, 0.5, 6]} color="#444444" position={[0, 0.1, 0]} />
          <Part kind="cone" args={[0.07, 0.36, 8]} color="#2C6E9E" position={[0, 0.2, 0]} />
          <Part kind="torus" args={[0.03, 0.008, 6, 10, Math.PI]} color="#444444" position={[-0.03, -0.15, 0]} rotation={[0, 0, Math.PI]} />
        </group>
      );
    case "key":
      return (
        <group rotation={[0.4, -0.5, 0.3]}>
          <Part kind="torus" args={[0.025, 0.008, 6, 12]} color="#D8B04A" />
          <Part args={[0.1, 0.014, 0.008]} color="#D8B04A" position={[0.07, 0, 0]} />
          <Part args={[0.012, 0.025, 0.008]} color="#D8B04A" position={[0.11, -0.015, 0]} />
        </group>
      );
    case "ticket":
      return (
        <group rotation={[0.6, -0.3, 0.1]}>
          <Part args={[0.12, 0.06, 0.002]} color="#F4EEDC" />
          <Part args={[0.12, 0.012, 0.0025]} color="#3C8D5A" position={[0, 0.018, 0]} />
        </group>
      );
    case "bag":
      return (
        <group position={[0, -0.05, 0]} rotation={[0.2, -0.4, 0]}>
          <Part args={[0.2, 0.15, 0.07]} color="#B5653F" />
          <Part kind="torus" args={[0.05, 0.008, 6, 12, Math.PI]} color="#6B3A22" position={[0, 0.075, 0]} />
        </group>
      );
  }
}
