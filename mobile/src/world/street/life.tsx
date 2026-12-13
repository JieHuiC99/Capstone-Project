import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Platform } from "react-native";
import { AnimationMixer, Box3, CircleGeometry, Group, MeshBasicMaterial, Vector3, type Mesh, type Object3D } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { Point } from "../cafe/layout";
import { walkerAt, WALKERS, type Walker } from "./layout";
import { MODELS, modelSource, placeable, useModel, type ModelName } from "../cafe/models";

import { STREET_NPCS } from "./layout";
import type { ItemKey } from "./items";

/**
 * Street life and shadows (13 Dec): soft shadows under everyone,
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

const PERSON_HEIGHT = 1.62;

function castShadows(root: Object3D) {
  if (!REAL_SHADOWS) return;
  root.traverse((o) => {
    if ((o as Mesh).isMesh) o.castShadow = true;
  });
}

/** One passer-by: a Kenney character walking up and down its lane, waiting if you are in the way. */
function WalkingPerson({ walker, player }: { walker: Walker; player: MutableRefObject<Point> }) {
  const gltf = useLoader(GLTFLoader, modelSource(MODELS[walker.model])) as GLTF;
  const body = useMemo(() => {
    const raw = placeable(gltf.scene, 1, true);
    const height = new Box3().setFromObject(raw).getSize(new Vector3()).y || 1;
    raw.scale.setScalar(PERSON_HEIGHT / height);
    castShadows(raw);
    return raw;
  }, [gltf]);
  const mixer = useMemo(() => new AnimationMixer(body), [body]);
  const clips = useMemo(() => {
    const find = (name: string) => gltf.animations.find((c) => c.name === name);
    const walk = find("walk");
    const idle = find("idle");
    return { walk: walk && mixer.clipAction(walk), idle: idle && mixer.clipAction(idle) };
  }, [gltf, mixer]);
  const holder = useRef<Group>(null);
  const clock = useRef(0);
  const waiting = useRef(false);

  useEffect(() => {
    clips.walk?.play();
    return () => void mixer.stopAllAction();
  }, [clips, mixer]);

  useFrame((_, raw) => {
    const delta = Math.min(raw, 0.1);
    const here = walkerAt(walker, clock.current);
    const ahead = (player.current.x - here.x) * here.dir;
    const blocked = Math.abs(player.current.z - walker.lane) < 0.9 && ahead > 0 && ahead < 1.4;
    if (blocked !== waiting.current) {
      waiting.current = blocked;
      const [from, to] = blocked ? [clips.walk, clips.idle] : [clips.idle, clips.walk];
      to?.reset().fadeIn(0.25).play();
      from?.fadeOut(0.25);
    }
    if (!blocked) clock.current += delta;
    mixer.update(delta);
    const now = walkerAt(walker, clock.current);
    if (holder.current) {
      holder.current.position.set(now.x, 0, walker.lane);
      holder.current.rotation.y = now.dir > 0 ? Math.PI / 2 : -Math.PI / 2; // facing +x or -x
    }
  });

  return (
    <group ref={holder}>
      <primitive object={body} />
      <Blob />
    </group>
  );
}

/** People walking up and down the street (Kenney characters with their walk animation). */
export function Passersby({ player }: { player: MutableRefObject<Point> }) {
  return (
    <>
      {WALKERS.map((w) => (
        <WalkingPerson key={w.model} walker={w} player={player} />
      ))}
    </>
  );
}

/** A model scaled so its longest side is `fit` metres (cars, plants, a parasol). */
export function Fitted({ model, fit, position, rotation = 0, word }: { model: ModelName; fit: number; position: [number, number, number]; rotation?: number; word?: string }) {
  const object = useModel(model, 1);
  const scaled = useMemo(() => {
    const size = new Box3().setFromObject(object).getSize(new Vector3());
    object.scale.setScalar(fit / (Math.max(size.x, size.z, size.y) || 1));
    object.userData.word = word;
    castShadows(object);
    return object;
  }, [object, fit, word]);
  return <primitive object={scaled} position={position} rotation={[0, rotation, 0]} />;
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
