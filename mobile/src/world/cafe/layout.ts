/**
 * The café's floor plan in metres, as plain data: where things stand, what blocks walking,
 * and where the NPCs wait. y is up; the counter is along the back wall (negative z) and the
 * door is in the front wall (positive z). Pure, so movement and talking range are unit-tested.
 */

export type Box = { minX: number; maxX: number; minZ: number; maxZ: number };
export type Point = { x: number; z: number };
/** The walkable rectangle: the room's walls, or the ends and fronts of the street. */
export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

export const ROOM = { minX: -6, maxX: 6, minZ: -5, maxZ: 5, height: 3.2 };
export const EYE_HEIGHT = 1.6;
export const PLAYER_RADIUS = 0.3;
export const WALK_SPEED = 2.2; // m/s
export const TALK_RANGE = 1.9; // m

/** Just inside the door, looking towards the counter (yaw 0 looks along -z). */
export const SPAWN = { x: 3.6, z: 3.8, yaw: 0.45 };

const around = (x: number, z: number, half: number, halfZ = half): Box => ({
  minX: x - half,
  maxX: x + half,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});

export const TABLES: Point[] = [
  { x: 2.8, z: -1.9 }, // Yuki's
  { x: 2.8, z: 1.5 },
  { x: -2.4, z: 2.5 }, // Lotl's
  { x: -3.0, z: -0.2 },
  { x: 0.4, z: 4.1 },
];

/** Ken's laptop table against the left wall, under the first window. */
export const KEN_DESK: Point = { x: -5.78, z: 2.6 };

export type NpcId = "barista" | "yuki" | "ken" | "lotl";
/** A person standing in a world; `Id` is the world's own set of names. */
export type Npc<Id extends string = NpcId> = { id: Id; x: number; z: number; facing: number };

export const NPCS: Npc[] = [
  { id: "barista", x: -2, z: -3.3, facing: 0 },
  { id: "yuki", x: 1.4, z: -1.9, facing: Math.PI / 2 },
  { id: "ken", x: -4.9, z: 1.6, facing: Math.PI / 2 },
  { id: "lotl", x: -1.05, z: 2.5, facing: -Math.PI / 2 },
];

export const COLLIDERS: Box[] = [
  // the counter and everything behind it
  { minX: ROOM.minX, maxX: 0.45, minZ: ROOM.minZ, maxZ: -2.2 },
  // bar stools at the far end of the counter
  { minX: -4.85, maxX: -3.45, minZ: -2.2, maxZ: -1.7 },
  // kitchen cabinets and fridge along the back wall
  { minX: 0.45, maxX: 3.4, minZ: ROOM.minZ, maxZ: -4.25 },
  // tables with their chairs
  ...TABLES.map((t) => around(t.x, t.z, 1.05, 0.6)),
  // Ken's laptop table, the bench by the door, the reading nook in the back-right corner
  { minX: ROOM.minX, maxX: KEN_DESK.x + 0.25, minZ: KEN_DESK.z - 0.55, maxZ: KEN_DESK.z + 0.55 },
  { minX: 1.4, maxX: 3.0, minZ: 4.5, maxZ: ROOM.maxZ },
  { minX: -3.45, maxX: -2.55, minZ: 4.45, maxZ: ROOM.maxZ }, // tall bookcase on the front wall
  { minX: 4.45, maxX: 5.4, minZ: -4.3, maxZ: -1.1 },
  around(5.7, -0.75, 0.2),
  // sofa corner by the right wall
  { minX: 4.9, maxX: ROOM.maxX, minZ: -0.2, maxZ: 2.2 },
  { minX: 4.0, maxX: 4.85, minZ: 0.35, maxZ: 1.65 },
  // bookcase on the left wall, plants in the corners, coat rack by the door
  { minX: ROOM.minX, maxX: -5.45, minZ: -0.6, maxZ: 0.6 },
  around(-5.5, 4.5, 0.4),
  around(5.5, -4.5, 0.4),
  around(5.4, 4.4, 0.35),
  // pastel plants (cosy-decor.tsx): by the bookcase, either side of the tall bookcase
  { minX: ROOM.minX, maxX: -5.45, minZ: 0.8, maxZ: 1.3 },
  around(-3.85, 4.72, 0.25),
  around(-2.33, 4.72, 0.2),
  // the window seat where the cat sleeps, under the second window
  { minX: ROOM.minX, maxX: -5.5, minZ: 3.2, maxZ: 4.06 },
  // customers stand still (the barista is already behind the counter)
  ...NPCS.filter((n) => n.id !== "barista").map((n) => around(n.x, n.z, 0.3)),
];

function overlaps(p: Point, radius: number, box: Box): boolean {
  return (
    p.x + radius > box.minX && p.x - radius < box.maxX && p.z + radius > box.minZ && p.z - radius < box.maxZ
  );
}

function blocked(p: Point, radius: number, colliders: readonly Box[], bounds: Bounds): boolean {
  if (
    p.x - radius < bounds.minX ||
    p.x + radius > bounds.maxX ||
    p.z - radius < bounds.minZ ||
    p.z + radius > bounds.maxZ
  ) {
    return true;
  }
  return colliders.some((box) => overlaps(p, radius, box));
}

/**
 * Moves by (dx, dz) unless that walks into a wall or furniture. Each axis is tried on its
 * own, so walking diagonally into a wall slides along it instead of stopping dead.
 */
export function moveWithCollisions(
  from: Point,
  dx: number,
  dz: number,
  colliders: readonly Box[] = COLLIDERS,
  radius = PLAYER_RADIUS,
  bounds: Bounds = ROOM,
): Point {
  let next = { ...from };
  const tryX = { x: next.x + dx, z: next.z };
  if (!blocked(tryX, radius, colliders, bounds)) next = tryX;
  const tryZ = { x: next.x, z: next.z + dz };
  if (!blocked(tryZ, radius, colliders, bounds)) next = tryZ;
  return next;
}

/** The closest NPC within talking range, or null. */
export function nearestNpc<Id extends string = NpcId>(
  p: Point,
  npcs: readonly Npc<Id>[] = NPCS as unknown as Npc<Id>[],
  range = TALK_RANGE,
): Npc<Id> | null {
  let best: Npc<Id> | null = null;
  let bestDistance = range;
  for (const npc of npcs) {
    const d = Math.hypot(npc.x - p.x, npc.z - p.z);
    if (d <= bestDistance) {
      best = npc;
      bestDistance = d;
    }
  }
  return best;
}

/** Turns a stick or key direction (x right, y forward) into a world move for the given yaw. */
export function walkDelta(yaw: number, right: number, forward: number, distance: number) {
  const length = Math.hypot(right, forward);
  if (length < 0.05) return { dx: 0, dz: 0 };
  const scale = (Math.min(length, 1) * distance) / length;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // yaw 0 looks along -z; right is +x
  return {
    dx: (right * cos - forward * sin) * scale,
    dz: (-right * sin - forward * cos) * scale,
  };
}
