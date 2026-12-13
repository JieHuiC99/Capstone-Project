import type { Bounds, Box, Npc, Point } from "../cafe/layout";
import type { WalkArea } from "../cafe/player";
import type { StreetWordKey } from "./words";

/**
 * Lotl Street: one pedestrian shopping street (x along the street, -z is north). Shops line
 * both sides, the station closes the west end and the park the east end. Pure data, so the
 * walking rules are unit-tested without a GPU. Units are metres; yaw 0 looks along -z.
 */

/** Where the player can walk: the street between the shop fronts, from the station to the park. */
export const STREET: Bounds & { shopDepth: number } = { minX: -16, maxX: 16, minZ: -3.6, maxZ: 3.6, shopDepth: 6 };

export type Side = "north" | "south";
/** `roof: "tile"` is an older shop with a grey tiled eave; "flat" is a modern front. */
export type Shop = {
  key: StreetWordKey;
  side: Side;
  x: number;
  height: number;
  wall: string;
  accent: string;
  roof: "tile" | "flat";
  noren?: string;
};

export const SHOP_WIDTH = 6;

/** Five shops a side, 6 m each, from x = -15 to 15. The café is in the middle of the north side. */
export const SHOPS: Shop[] = [
  { key: "bakery", side: "north", x: -12, height: 6.4, wall: "#F6E3C8", accent: "#C8874A", roof: "tile", noren: "#2C3E6B" },
  { key: "bookshop", side: "north", x: -6, height: 7.2, wall: "#E4ECF4", accent: "#3E6FA8", roof: "flat" },
  { key: "cafe", side: "north", x: 0, height: 6.6, wall: "#FBE4EA", accent: "#B83A62", roof: "tile", noren: "#7A2E45" },
  { key: "florist", side: "north", x: 6, height: 6.2, wall: "#F1F6E6", accent: "#5F9E58", roof: "tile" },
  { key: "convenience", side: "north", x: 12, height: 6.0, wall: "#FFFFFF", accent: "#2EC4B6", roof: "flat" },
  { key: "post_office", side: "south", x: -12, height: 7.0, wall: "#FDEDEA", accent: "#D9473B", roof: "flat" },
  { key: "bank", side: "south", x: -6, height: 7.6, wall: "#ECE9E4", accent: "#5B5F73", roof: "flat" },
  { key: "restaurant", side: "south", x: 0, height: 6.4, wall: "#FFF3DD", accent: "#E07B39", roof: "tile", noren: "#2C3E6B" },
  { key: "greengrocer", side: "south", x: 6, height: 6.0, wall: "#EEF6EC", accent: "#3D8B4F", roof: "tile" },
  { key: "pharmacy", side: "south", x: 12, height: 6.8, wall: "#EAF5F7", accent: "#2A9D8F", roof: "flat" },
];

/** The café's door, in the middle of its shop front. Walking up to it offers to go in. */
export const CAFE_DOOR: Point = { x: 0, z: STREET.minZ };

/** By the greengrocer, looking west down the street with the café ahead on the right. */
export const SPAWN = { x: 4, z: 1.2, yaw: 1.09 };

export type StreetNpcId = "passerby" | "shopkeeper" | "hana" | "lotl";
/** What the player can be next to: a person, or the café door (which opens the café). */
export type StreetSpot = StreetNpcId | "cafe-door";

/** facing 0 looks along +z (south); the north side's people face the street with facing 0. */
export const STREET_NPCS: Npc<StreetNpcId>[] = [
  { id: "passerby", x: -10.5, z: 0.6, facing: Math.PI / 2 },
  { id: "shopkeeper", x: 8.1, z: 2.7, facing: Math.PI },
  { id: "hana", x: -6.2, z: -2.6, facing: 0 },
  { id: "lotl", x: 2.7, z: -2.7, facing: 0 }, // beside the café, out of the door's range
];

/** Tappable things on the pavement that teach a word, with where they stand. */
export type StreetThing = { key: StreetWordKey; x: number; z: number };
export const THINGS: StreetThing[] = [
  { key: "vending_machine", x: 12.6, z: -3.15 }, // three in a row outside the convenience store
  { key: "postbox", x: -9.1, z: 3.2 },
  { key: "bus_stop", x: -8.4, z: -3.2 },
  { key: "bicycle", x: -14.4, z: 2.9 },
  { key: "apple", x: 6, z: 2.95 },
  { key: "tree", x: 15, z: -2.4 },
  { key: "tree", x: 15, z: 2.4 },
  { key: "traffic_light", x: -13.2, z: -3.25 }, // at the zebra crossing by the station
  { key: "lantern", x: 0, z: STREET.maxZ }, // a pair hung outside the restaurant
  { key: "shrine", x: 21, z: 0 }, // a torii and a small shrine past the park gate
];

/** Nobori: tall shop banners on a pole against the shop front. */
export const NOBORI: (Point & { colour: string; text: string })[] = [
  { x: -14.6, z: -3.3, colour: "#C8874A", text: "焼きたて" }, // bakery: fresh from the oven
  { x: 3.4, z: -3.3, colour: "#5F9E58", text: "季節の花" }, // florist: flowers of the season
  { x: 2.6, z: 3.3, colour: "#C0392B", text: "ランチ" }, // restaurant: lunch
  { x: 8.8, z: 3.3, colour: "#3D8B4F", text: "新鮮" }, // greengrocer: fresh
];

/** Flower buckets out in front of the florist. */
export const FLOWER_STAND: Box = { minX: 4.5, maxX: 7.5, minZ: STREET.minZ, maxZ: -3.05 };

/** The zebra crossing near the station, and the 止まれ (stop) marking before it. */
export const CROSSING_X = -12.6;

/** The shopping-street arch over the west end, in front of the station; its two pillars. */
export const ARCH_X = -15.4;
export const ARCH_PILLARS: Point[] = [
  { x: ARCH_X, z: STREET.minZ + 0.2 },
  { x: ARCH_X, z: STREET.maxZ - 0.2 },
];

const around = (x: number, z: number, half: number, halfZ = half): Box => ({
  minX: x - half,
  maxX: x + half,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});

/** Utility poles, each with a street lamp, down both pavements. */
export const LAMPS: Point[] = [-9, -3, 3, 9].flatMap((x) => [
  { x, z: STREET.minZ + 0.35 },
  { x, z: STREET.maxZ - 0.35 },
]);

/**
 * 14 Dec: furniture-kit models out on the street (Kenney, CC0, already in the app): potted
 * plants by shop doors, a café terrace and a bench. `word` makes one tappable.
 */
export type Decor = { model: "plant" | "tableRound" | "chair" | "bench"; x: number; z: number; rotation?: number; word?: StreetWordKey };
export const DECOR: Decor[] = [
  { model: "plant", x: -10.4, z: -3.25 },
  { model: "plant", x: -4.4, z: -3.25 },
  { model: "plant", x: -10.6, z: 3.25 },
  { model: "plant", x: -4.4, z: 3.25 },
  { model: "plant", x: 10.4, z: 3.25 },
  { model: "tableRound", x: -2.4, z: -2.75 }, // the café's terrace
  { model: "chair", x: -3.1, z: -2.75, rotation: Math.PI / 2 },
  { model: "chair", x: -1.7, z: -2.75, rotation: -Math.PI / 2 },
  { model: "bench", x: -1.5, z: 3.2, rotation: Math.PI, word: "bench" },
];
const DECOR_HALF: Record<Decor["model"], [number, number]> = {
  plant: [0.3, 0.3],
  tableRound: [0.45, 0.45],
  chair: [0.3, 0.3],
  bench: [0.9, 0.3],
};

export const STREET_COLLIDERS: Box[] = [
  ...DECOR.map((d) => around(d.x, d.z, ...DECOR_HALF[d.model])),
  around(12.6, -3.2, 1.45, 0.45), // a row of three vending machines
  around(-9.1, 3.25, 0.3), // postbox
  { minX: -9.4, maxX: -7.2, minZ: STREET.minZ, maxZ: -2.75 }, // bus stop bench and sign
  around(-14.4, 2.95, 0.95, 0.4), // bicycles at the rack
  { minX: 4.7, maxX: 7.3, minZ: 2.35, maxZ: STREET.maxZ }, // the fruit stall
  around(15, -2.4, 0.55),
  around(15, 2.4, 0.55), // the park's trees
  ...LAMPS.map((p) => around(p.x, p.z, 0.18)), // utility poles with their street lamps
  ...NOBORI.map((p) => around(p.x, p.z, 0.12)),
  FLOWER_STAND,
  around(-13.2, -3.25, 0.15), // the traffic light
  ...ARCH_PILLARS.map((p) => around(p.x, p.z, 0.2)),
  // people stand still
  ...STREET_NPCS.map((n) => around(n.x, n.z, 0.3)),
];

/** The door counts as a spot in talking range, so the player reports it like a person. */
export const STREET_AREA: WalkArea<StreetSpot> = {
  spawn: SPAWN,
  bounds: STREET,
  colliders: STREET_COLLIDERS,
  npcs: [...STREET_NPCS, { id: "cafe-door", x: CAFE_DOOR.x, z: CAFE_DOOR.z, facing: 0 }],
};
