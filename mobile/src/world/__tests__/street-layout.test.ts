import { TALK_RANGE, moveWithCollisions, nearestNpc, type Point } from "@/world/cafe/layout";
import { STREET_DRILLS, STREET_NAMES } from "@/world/street/drills";
import {
  CAFE_DOOR,
  SHOPS,
  SPAWN,
  STREET,
  STREET_AREA,
  STREET_COLLIDERS,
  STREET_NPCS,
  THINGS,
} from "@/world/street/layout";
import { STREET_ROWS, signText, streetLanguage, streetWords, type StreetWordKey } from "@/world/street/words";

// Node's file API in a test, typed locally as in story-art.test.tsx (the app has no Node types).
declare const __dirname: string;
const { readFileSync } = require("fs") as { readFileSync(file: string, encoding: string): string };
const { join } = require("path") as { join(...parts: string[]): string };

const LANGUAGES = ["ja", "zh", "ko", "en"] as const;
const move = (p: Point, dx: number, dz: number, colliders = STREET_COLLIDERS) =>
  moveWithCollisions(p, dx, dz, colliders, 0.3, STREET);

/** The real seeded practice sentences, read from the backend's content files. */
const BACKEND = join(__dirname, "..", "..", "..", "..", "backend");
function seeded(lang: (typeof LANGUAGES)[number]): string[] {
  const file =
    lang === "ja" ? join(BACKEND, "voice", "data", "practice_sentences.json") : join(BACKEND, "content", lang, "sentences.json");
  const data = JSON.parse(readFileSync(file, "utf8"));
  const rows: { text: string }[] = Array.isArray(data) ? data : data.sentences;
  return rows.map((r) => r.text);
}

/** Every spot reachable from the spawn point, on a 0.1 m grid. */
function reachable(): Point[] {
  const step = 0.1;
  const key = (p: Point) => `${Math.round(p.x / step)},${Math.round(p.z / step)}`;
  const start = { x: SPAWN.x, z: SPAWN.z };
  const seen = new Set([key(start)]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const next = move(queue[i], dx, dz);
      const k = key(next);
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(next);
      }
    }
  }
  return queue;
}

describe("FR-WORLD-01 Lotl Street floor plan", () => {
  const spots = reachable();

  test("the spawn point is free and the street ends stop the player", () => {
    expect(move({ x: SPAWN.x, z: SPAWN.z }, 0, 0)).toEqual({ x: SPAWN.x, z: SPAWN.z });
    let p = { x: 0, z: 0 };
    for (let i = 0; i < 300; i++) p = move(p, 0.1, 0);
    expect(p.x).toBeLessThanOrEqual(STREET.maxX);
    for (let i = 0; i < 100; i++) p = move(p, 0, 0.1);
    expect(p.z).toBeLessThanOrEqual(STREET.maxZ);
  });

  test("most of the street is open to walk", () => {
    expect(spots.length).toBeGreaterThan(15000);
  });

  test("every person and the café door can be walked up to", () => {
    for (const npc of STREET_AREA.npcs) {
      const close = spots.some((p) => Math.hypot(p.x - npc.x, p.z - npc.z) <= TALK_RANGE);
      expect({ npc: npc.id, close }).toEqual({ npc: npc.id, close: true });
    }
  });

  test("standing at the café door offers the door, not Lotl beside it", () => {
    expect(nearestNpc({ x: CAFE_DOOR.x, z: STREET.minZ + 0.3 }, STREET_AREA.npcs)?.id).toBe("cafe-door");
    expect(nearestNpc({ x: SPAWN.x, z: SPAWN.z }, STREET_AREA.npcs)).toBeNull();
  });

  test("nobody stands inside street furniture", () => {
    for (const npc of STREET_NPCS) {
      const others = STREET_COLLIDERS.filter(
        (b) => !(Math.abs((b.minX + b.maxX) / 2 - npc.x) < 0.01 && Math.abs((b.minZ + b.maxZ) / 2 - npc.z) < 0.01),
      );
      expect(move({ x: npc.x, z: npc.z }, 0, 0, others)).toEqual({ x: npc.x, z: npc.z });
    }
  });

  test("shops fill both sides without overlapping, with the café in the middle of the north side", () => {
    for (const side of ["north", "south"] as const) {
      const xs = SHOPS.filter((s) => s.side === side).map((s) => s.x).sort((a, b) => a - b);
      expect(xs).toEqual([-12, -6, 0, 6, 12]);
    }
    expect(SHOPS.find((s) => s.key === "cafe")).toMatchObject({ side: "north", x: CAFE_DOOR.x });
  });
});

describe("FR-WORLD-02 signs in the learner's language", () => {
  const keys = Object.keys(STREET_ROWS) as StreetWordKey[];

  test("every shop and pavement thing has a word", () => {
    for (const k of [...SHOPS.map((s) => s.key), ...THINGS.map((t) => t.key), "station", "park"] as StreetWordKey[]) {
      expect(keys).toContain(k);
    }
  });

  test.each(LANGUAGES)("%s words are complete and in the form the add-word API accepts", (lang) => {
    const words = streetWords(lang);
    for (const k of keys) {
      const w = words[k];
      expect(w.expression.trim()).not.toBe("");
      expect(w.meaning.trim()).not.toBe("");
      if (lang === "ja") expect(w.reading).toMatch(/^[\u3040-\u30ffー]+$/); // kana, as the API requires
      if (lang === "en") expect(w.expression).toMatch(/^[A-Za-z][A-Za-z' -]*$/);
      if (lang === "ko") expect(w.expression).toMatch(/[\uac00-\ud7af]/);
      if (lang === "zh") expect(w.expression).toMatch(/[\u4e00-\u9fff]/);
    }
  });

  test("signs show the word; English signs are title case", () => {
    expect(signText(streetWords("ja").bakery, "ja")).toBe("パン屋");
    expect(signText(streetWords("en").post_office, "en")).toBe("Post Office");
    expect(streetWords("en").bakery).toEqual({ id: "bakery", expression: "bakery", reading: "", meaning: "kedai roti" });
  });

  test("the street follows the course; anything else falls back to Japanese", () => {
    expect(streetLanguage("ko")).toBe("ko");
    expect(streetLanguage(undefined)).toBe("ja");
    expect(streetLanguage("fr")).toBe("ja");
  });
});

describe("FR-WORLD-04 passers-by drills", () => {
  test.each(LANGUAGES)("every %s target is a seeded practice sentence, so speech can be scored", (lang) => {
    const sentences = seeded(lang);
    for (const [npc, drill] of Object.entries(STREET_DRILLS[lang])) {
      expect({ npc, target: drill.target, seeded: sentences.includes(drill.target) }).toEqual({
        npc,
        target: drill.target,
        seeded: true,
      });
      expect(drill.line && drill.lineMeaning && drill.meaning).toBeTruthy();
    }
  });

  test("asking the way (the old 2D roleplay) now happens with the passer-by", () => {
    expect(STREET_DRILLS.ja.passerby.target).toBe("駅はどこですか。");
    expect(Object.keys(STREET_NAMES).sort()).toEqual(STREET_NPCS.map((n) => n.id).sort());
  });
});

describe("3D worlds on phones are played sideways", () => {
  const { needsSideways } = require("@/world/sideways") as typeof import("@/world/sideways");
  test("an upright touch screen is asked to turn; landscape phones and laptops are not", () => {
    expect(needsSideways(390, 844, true)).toBe(true);
    expect(needsSideways(844, 390, true)).toBe(false);
    expect(needsSideways(800, 1200, false)).toBe(false);
  });
});

describe("street hotbar and passers-by (13 Dec)", () => {
  const items = require("@/world/street/items") as typeof import("@/world/street/items");
  const life = require("@/world/street/layout") as typeof import("@/world/street/layout");
  const { STREET } = require("@/world/street/layout") as typeof import("@/world/street/layout");

  test("six items, each a word in every course; keys 1-6 and the wheel pick them", () => {
    expect(items.HOTBAR).toHaveLength(6);
    for (const lang of ["ja", "zh", "ko", "en"] as const) {
      const words = items.itemWords(lang);
      for (const key of items.HOTBAR) expect(words[key].expression).toBeTruthy();
    }
    expect(items.itemWords("ja").wallet).toMatchObject({ expression: "財布", reading: "さいふ" });
    expect(items.slotForKey("Digit1")).toBe(0);
    expect(items.slotForKey("Numpad6")).toBe(5);
    expect(items.slotForKey("KeyW")).toBeNull();
    expect(items.stepSlot(null, 1)).toBe(0);
    expect(items.stepSlot(5, 1)).toBe(0);
    expect(items.stepSlot(0, -1)).toBe(5);
  });

  test("passers-by walk there and back inside the street", () => {
    for (const w of life.WALKERS) {
      for (let t = 0; t < 120; t += 0.7) {
        const { x } = life.walkerAt(w, t);
        expect(x).toBeGreaterThanOrEqual(STREET.minX);
        expect(x).toBeLessThanOrEqual(STREET.maxX);
      }
      expect(Math.abs(w.lane)).toBeLessThan(STREET.maxZ);
    }
    const w = life.WALKERS[0];
    const span = w.to - w.from;
    expect(life.walkerAt(w, (span - w.offset + span / 2) / w.speed).dir).toBe(-1);
  });
});

describe("FR-CHAT-11 reading help in 3D conversations (14 Dec)", () => {
  test("every drill line and phrase in ja, zh and ko has a generated reading", () => {
    const { DRILL_READINGS } = require("@/world/drill-readings") as typeof import("@/world/drill-readings");
    const { DRILLS } = require("@/world/cafe/drills") as typeof import("@/world/cafe/drills");
    const { STREET_DRILLS } = require("@/world/street/drills") as typeof import("@/world/street/drills");
    for (const set of [DRILLS, STREET_DRILLS] as Record<string, Record<string, { line: string; target: string }>>[]) {
      for (const lang of ["ja", "zh", "ko"]) {
        for (const drill of Object.values(set[lang])) {
          expect(DRILL_READINGS[drill.line]).toBeTruthy();
          expect(DRILL_READINGS[drill.target]).toBeTruthy();
        }
      }
    }
  });
});
