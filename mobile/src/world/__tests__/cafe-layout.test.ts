import { COLLIDERS, NPCS, ROOM, SPAWN, moveWithCollisions, nearestNpc, walkDelta } from "@/world/cafe/layout";
import { DRILLS, phraseMatches } from "@/world/cafe/drills";

/** The seeded Japanese practice sentences (backend/voice/data/practice_sentences.json). */
const SEEDED = [
  "コーヒーを一杯ください。",
  "はじめまして、よろしくお願いします。",
  "すみません、もう一度お願いします。",
  "水を飲みたいです。",
];

describe("café floor plan", () => {
  test("the spawn point is free", () => {
    expect(moveWithCollisions({ x: SPAWN.x, z: SPAWN.z }, 0, 0)).toEqual({ x: SPAWN.x, z: SPAWN.z });
    const p = moveWithCollisions({ x: SPAWN.x, z: SPAWN.z }, 0.1, 0);
    expect(p.x).toBeCloseTo(SPAWN.x + 0.1);
  });

  test("walls stop the player", () => {
    let p = { x: 0, z: 4 };
    for (let i = 0; i < 100; i++) p = moveWithCollisions(p, 0, 0.1);
    expect(p.z).toBeLessThanOrEqual(ROOM.maxZ);
    expect(p.z).toBeGreaterThan(ROOM.maxZ - 0.5);
  });

  test("the counter stops the player from walking behind it", () => {
    let p = { x: -2, z: -1 };
    for (let i = 0; i < 100; i++) p = moveWithCollisions(p, 0, -0.1);
    expect(p.z).toBeGreaterThan(-2.2);
  });

  test("walking diagonally into a wall slides along it", () => {
    const start = { x: 0, z: ROOM.maxZ - 0.31 };
    const p = moveWithCollisions(start, 0.2, 0.2);
    expect(p.x).toBeCloseTo(0.2);
    expect(p.z).toBe(start.z);
  });

  test("no NPC stands inside furniture except the barista's counter", () => {
    for (const npc of NPCS.filter((n) => n.id !== "barista")) {
      const others = COLLIDERS.filter(
        (b) => !(Math.abs((b.minX + b.maxX) / 2 - npc.x) < 0.01 && Math.abs((b.minZ + b.maxZ) / 2 - npc.z) < 0.01),
      );
      expect(moveWithCollisions({ x: npc.x, z: npc.z }, 0, 0, others, 0.05)).toEqual({ x: npc.x, z: npc.z });
    }
  });

  test("the barista can be reached from in front of the counter", () => {
    expect(nearestNpc({ x: -2, z: -1.85 })?.id).toBe("barista");
    expect(nearestNpc({ x: SPAWN.x, z: SPAWN.z })).toBeNull();
  });

  test("walkDelta: yaw 0 walks along -z, right is +x", () => {
    const fwd = walkDelta(0, 0, 1, 1);
    expect(fwd.dx).toBeCloseTo(0);
    expect(fwd.dz).toBeCloseTo(-1);
    const right = walkDelta(0, 1, 0, 1);
    expect(right.dx).toBeCloseTo(1);
    expect(right.dz).toBeCloseTo(0);
    expect(walkDelta(0, 0.01, 0.01, 1)).toEqual({ dx: 0, dz: 0 });
  });
});

describe("NPC drills", () => {
  test("every Japanese drill phrase is a seeded practice sentence, so speech can be scored", () => {
    for (const drill of Object.values(DRILLS.ja)) expect(SEEDED).toContain(drill.target);
  });

  test("typed answers ignore punctuation, spaces and case", () => {
    expect(phraseMatches("水を飲みたいです", "水を飲みたいです。")).toBe(true);
    expect(phraseMatches("nice to meet you", "Nice to meet you.")).toBe(true);
    expect(phraseMatches("水を飲みます", "水を飲みたいです。")).toBe(false);
    expect(phraseMatches("", "水を飲みたいです。")).toBe(false);
  });
});
