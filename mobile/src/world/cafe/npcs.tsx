import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import {
  AnimationMixer,
  Box3,
  Color,
  LoopOnce,
  Vector3,
  type AnimationAction,
  type Group,
  type Material,
  type Mesh,
} from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { LotlModel } from "../lotl-model";
import { NPCS, type Npc, type NpcId, type Point } from "./layout";
import { MODELS, modelSource, placeable } from "./models";
import { HitBox } from "./props";

/**
 * The café's people: the barista (the roleplay partner), two customers who run speaking
 * drills, and Lotl. The Kenney characters are skinned and animated (idle, nod, talk); each
 * NPC turns to face the player when the player comes close. `userData.npc` makes them
 * tappable, which opens the conversation when the player is in range.
 */

const HEIGHT = 1.62; // m
const TURN_RANGE = 3.2; // m

type Shared = { player: MutableRefObject<Point>; staticScene: boolean };

export function turnTowards(group: Group, npc: Npc<string>, player: Point, delta: number) {
  const dx = player.x - npc.x;
  const dz = player.z - npc.z;
  const target = Math.hypot(dx, dz) < TURN_RANGE ? Math.atan2(dx, dz) : npc.facing;
  let diff = target - group.rotation.y;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // shortest way round
  group.rotation.y += diff * Math.min(1, delta * 4);
}

export type CharacterModel = "barista" | "yuki" | "ken" | "grocer" | "hanaModel" | "stranger" | "walkerA" | "walkerB" | "walkerC";

/** Gives a copy its own tinted materials, so the same model can dress a different person. */
function tint(root: Group, colour: string) {
  const shade = new Color(colour);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const own = (m: Material) => {
      const copy = m.clone() as Material & { color?: Color };
      copy.color?.multiply(shade);
      return copy;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  });
}

/** A Kenney character standing at `npc`: idle animation, a one-off gesture, turns to the player. */
export function Character({
  npc,
  model,
  player,
  staticScene,
  gesture = 0,
  colour,
}: Shared & { npc: Npc<string>; model: CharacterModel; gesture?: number; colour?: string }) {
  const gltf = useLoader(GLTFLoader, modelSource(MODELS[model])) as GLTF;
  const body = useMemo(() => {
    const raw = placeable(gltf.scene, 1, true);
    const height = new Box3().setFromObject(raw).getSize(new Vector3()).y || 1;
    raw.scale.setScalar(HEIGHT / height);
    if (colour) tint(raw, colour);
    return raw;
  }, [gltf, colour]);
  const holder = useRef<Group>(null);
  const mixer = useMemo(() => new AnimationMixer(body), [body]);
  const actions = useMemo(() => {
    const out: Record<string, AnimationAction> = {};
    for (const clip of gltf.animations) out[clip.name] = mixer.clipAction(clip);
    return out;
  }, [gltf, mixer]);

  useEffect(() => {
    const idle = actions.idle ?? actions.static;
    if (!staticScene) idle?.play();
    return () => {
      mixer.stopAllAction();
    };
  }, [actions, mixer, staticScene]);

  // A gesture (a new reply, or the scenario ending) plays a one-off animation, then idle again.
  const lastGesture = useRef(gesture);
  useEffect(() => {
    if (gesture === lastGesture.current || staticScene) return;
    lastGesture.current = gesture;
    const once = actions["interact-right"] ?? actions["emote-yes"];
    if (!once) return;
    once.reset().setLoop(LoopOnce, 1).fadeIn(0.15).play();
    once.clampWhenFinished = false;
  }, [gesture, actions, staticScene]);

  useLayoutEffect(() => {
    body.userData.npc = npc.id;
    if (holder.current) holder.current.rotation.y = npc.facing;
  }, [body, npc]);

  useFrame((_, delta) => {
    if (!staticScene) mixer.update(Math.min(delta, 0.1));
    if (holder.current) turnTowards(holder.current, npc, player.current, delta);
  });

  return (
    <group ref={holder} position={[npc.x, 0, npc.z]} userData={{ npc: npc.id }}>
      <HitBox size={[0.6, HEIGHT, 0.5]} />
      <primitive object={body} />
    </group>
  );
}

/** Lotl sits on the floor by its table, bobbing, and cheers when the order is done. */
export function LotlNpc({
  npc,
  player,
  staticScene,
  completed,
}: Shared & { npc: Npc<string>; completed: boolean }) {
  const holder = useRef<Group>(null);
  const body = useRef<Group>(null);
  const t = useRef(0);
  useFrame((_, delta) => {
    t.current += delta;
    if (holder.current) turnTowards(holder.current, npc, player.current, delta);
    if (body.current && !staticScene) {
      body.current.position.y = completed
        ? Math.abs(Math.sin(t.current * 6)) * 0.3
        : Math.sin(t.current * 2) * 0.03;
    }
  });
  return (
    <group ref={holder} position={[npc.x, 0, npc.z]} rotation={[0, npc.facing, 0]} userData={{ npc: npc.id }}>
      <HitBox size={[0.6, 0.7, 0.6]} />
      <group ref={body}>
        <LotlModel scale={0.8} />
      </group>
    </group>
  );
}

type Props = {
  partnerTurns: number;
  completed: boolean;
  staticScene: boolean;
  player: MutableRefObject<Point>;
};

const byId = (id: NpcId) => NPCS.find((n) => n.id === id)!;

export function CafeNpcs({ partnerTurns, completed, staticScene, player }: Props) {
  // The barista gestures on each new partner reply and once more when the order is done.
  const gesture = partnerTurns + (completed ? 1 : 0);
  const shared = { player, staticScene };
  return (
    <>
      <Character npc={byId("barista")} model="barista" gesture={gesture} {...shared} />
      <Character npc={byId("yuki")} model="yuki" {...shared} />
      <Character npc={byId("ken")} model="ken" {...shared} />
      <LotlNpc npc={byId("lotl")} completed={completed} {...shared} />
    </>
  );
}
