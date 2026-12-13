import {
  COLLIDERS,
  NPCS,
  ROOM,
  SPAWN,
  TALK_RANGE,
  moveWithCollisions,
  nearestNpc,
  walkDelta,
  type Point,
} from "@/world/cafe/layout";
import { DRILLS, phraseMatches } from "@/world/cafe/drills";

/**
 * Some of each language's seeded practice sentences: ja from
 * backend/voice/data/practice_sentences.json, the others from backend/content/{zh,ko,en}/sentences.json.
 */
const SEEDED: Record<keyof typeof DRILLS, string[]> = {
  ja: ["コーヒーを一杯ください。", "はじめまして、よろしくお願いします。", "すみません、もう一度お願いします。", "水を飲みたいです。"],
  zh: ["我很高兴认识你。", "我想喝一杯咖啡。", "现在几点？", "你想吃什么？"],
  ko: ["저는 말레이시아 사람이에요.", "커피를 마셔요.", "물을 주세요.", "이름이 뭐예요?"],
  en: ["I am a student.", "Sorry, I don't understand.", "Can I have some water, please?", "Thank you very much."],
};

/** Every spot the player can walk to from the door, on a 0.1 m grid. */
function reachable(): Point[] {
  const step = 0.1;
  const key = (p: Point) => `${Math.round(p.x / step)},${Math.round(p.z / step)}`;
  const start = { x: SPAWN.x, z: SPAWN.z };
  const seen = new Set([key(start)]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const next = moveWithCollisions(p, dx, dz);
      if (next.x === p.x && next.z === p.z) continue;
      const k = key(next);
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(next);
      }
    }
  }
  return queue;
}

describe("café floor plan", () => {
  test("the spawn point is free", () => {
    expect(moveWithCollisions({ x: SPAWN.x, z: SPAWN.z }, 0, 0)).toEqual({ x: SPAWN.x, z: SPAWN.z });
    const p = moveWithCollisions({ x: SPAWN.x, z: SPAWN.z }, 0.1, 0);
    expect(p.x).toBeCloseTo(SPAWN.x + 0.1);
  });

  test("walls stop the player", () => {
    let p = { x: -1.8, z: 4 };
    for (let i = 0; i < 100; i++) p = moveWithCollisions(p, 0, 0.1);
    expect(p.z).toBeLessThanOrEqual(ROOM.maxZ);
    expect(p.z).toBeGreaterThan(ROOM.maxZ - 0.5);
  });

  test("the counter stops the player from walking behind it", () => {
    let p = { x: -1.5, z: -1 };
    for (let i = 0; i < 100; i++) p = moveWithCollisions(p, 0, -0.1);
    expect(p.z).toBeGreaterThan(-2.2);
  });

  test("walking diagonally into a wall slides along it", () => {
    const start = { x: -1.8, z: ROOM.maxZ - 0.31 };
    const p = moveWithCollisions(start, 0.2, 0.2);
    expect(p.x).toBeCloseTo(-1.6);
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

  test("every NPC can be walked up to and talked to from the door", () => {
    const spots = reachable();
    expect(spots.length).toBeGreaterThan(1000); // most of the floor is open
    for (const npc of NPCS) {
      const close = spots.some((p) => Math.hypot(p.x - npc.x, p.z - npc.z) <= TALK_RANGE);
      expect({ npc: npc.id, close }).toEqual({ npc: npc.id, close: true });
    }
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
  test.each(["ja", "zh", "ko", "en"] as const)(
    "every %s drill phrase is a seeded practice sentence, so speech can be scored",
    (lang) => {
      for (const drill of Object.values(DRILLS[lang])) expect(SEEDED[lang]).toContain(drill.target);
    },
  );

  test("typed answers ignore punctuation, spaces and case", () => {
    expect(phraseMatches("水を飲みたいです", "水を飲みたいです。")).toBe(true);
    expect(phraseMatches("nice to meet you", "Nice to meet you.")).toBe(true);
    expect(phraseMatches("水を飲みます", "水を飲みたいです。")).toBe(false);
    expect(phraseMatches("", "水を飲みたいです。")).toBe(false);
  });
});

describe("soft café music (13 Dec)", () => {
  const { barNotes, PROGRESSION } = require("@/world/cafe/music") as typeof import("@/world/cafe/music");
  test("each bar is eight soft arpeggio notes from its own chord, inside the bar", () => {
    for (let bar = 0; bar < PROGRESSION.length; bar++) {
      const notes = barNotes(bar);
      expect(notes).toHaveLength(8);
      for (const [beat, midi] of notes) {
        expect(PROGRESSION[bar].chord).toContain(midi);
        expect(beat).toBeGreaterThanOrEqual(0);
        expect(beat).toBeLessThan(4);
      }
    }
  });
});

describe("soft street music (14 Dec)", () => {
  test("the street loop uses its own chords", () => {
    const { barNotes, PROGRESSION } = require("@/world/cafe/music") as typeof import("@/world/cafe/music");
    const street = [{ bass: 36, chord: [60, 64, 67, 74] }];
    expect(barNotes(0, street).every(([, m]) => street[0].chord.includes(m))).toBe(true);
    expect(barNotes(0)).toEqual(barNotes(0, PROGRESSION));
  });
});
