import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, type MutableRefObject } from "react";

import type { CafeInput } from "./input";
import {
  COLLIDERS,
  EYE_HEIGHT,
  NPCS,
  PLAYER_RADIUS,
  ROOM,
  SPAWN,
  WALK_SPEED,
  moveWithCollisions,
  nearestNpc,
  walkDelta,
  type Bounds,
  type Box,
  type Npc,
  type NpcId,
  type Point,
} from "./layout";

const MAX_PITCH = 1.2; // rad, about 70° up or down

/** Where a world starts the player and what blocks them. The café's is the default. */
export type WalkArea<Id extends string = string> = {
  spawn: { x: number; z: number; yaw: number };
  bounds: Bounds;
  colliders: readonly Box[];
  npcs: readonly Npc<Id>[];
};

export const CAFE_AREA: WalkArea<NpcId> = { spawn: SPAWN, bounds: ROOM, colliders: COLLIDERS, npcs: NPCS };

type Props<Id extends string> = {
  input: CafeInput;
  staticView: boolean; // reduce motion: no head bob
  position: MutableRefObject<Point>; // shared with the NPCs so they can turn to the player
  onNearNpc: (id: Id | null) => void;
  area?: WalkArea<Id>;
};

/** First-person camera: walks with collisions, looks with drag, reports the NPC in range. */
export function Player<Id extends string = NpcId>({
  input,
  staticView,
  position,
  onNearNpc,
  area = CAFE_AREA as unknown as WalkArea<Id>,
}: Props<Id>) {
  const { camera } = useThree();
  const view = useRef({ yaw: area.spawn.yaw, pitch: -0.05, bob: 0 });
  const near = useRef<Id | null>(null);

  useLayoutEffect(() => {
    camera.rotation.order = "YXZ";
    position.current = { x: area.spawn.x, z: area.spawn.z };
    camera.position.set(area.spawn.x, EYE_HEIGHT, area.spawn.z);
  }, [camera, position, area]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1); // a stalled frame should not teleport the player
    const v = view.current;
    v.yaw += input.look.yaw;
    v.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, v.pitch + input.look.pitch));
    input.look.yaw = 0;
    input.look.pitch = 0;

    let moving = false;
    if (!input.paused) {
      const right = input.stick.x + input.keys.x;
      const forward = input.stick.y + input.keys.y;
      const { dx, dz } = walkDelta(v.yaw, right, forward, WALK_SPEED * delta);
      if (dx || dz) {
        position.current = moveWithCollisions(position.current, dx, dz, area.colliders, PLAYER_RADIUS, area.bounds);
        moving = true;
      }
    }

    v.bob = moving && !staticView ? v.bob + delta * 9 : 0;
    camera.position.set(
      position.current.x,
      EYE_HEIGHT + (v.bob ? Math.sin(v.bob) * 0.035 : 0),
      position.current.z,
    );
    camera.rotation.set(v.pitch, v.yaw, 0);

    const npc = nearestNpc(position.current, area.npcs)?.id ?? null;
    if (npc !== near.current) {
      near.current = npc;
      onNearNpc(npc);
    }
  });

  return null;
}
