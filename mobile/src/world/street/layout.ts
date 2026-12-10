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
export type Shop = { key: StreetWordKey; side: Side; x: number; height: number; wall: string; accent: string };

export const SHOP_WIDTH = 6;

/** Five shops a side, 6 m each, from x = -15 to 15. The café is in the middle of the north side. */
export const SHOPS: Shop[] = [
  { key: "bakery", side: "north", x: -12, height: 4.6, wall: "#F6E3C8", accent: "#C8874A" },
  { key: "bookshop", side: "north", x: -6, height: 5.4, wall: "#E4ECF4", accent: "#3E6FA8" },
  { key: "cafe", side: "north", x: 0, height: 4.8, wall: "#FBE4EA", accent: "#B83A62" },
  { key: "florist", side: "north", x: 6, height: 4.4, wall: "#F1F6E6", accent: "#5F9E58" },
  { key: "convenience", side: "north", x: 12, height: 4.2, wall: "#FFFFFF", accent: "#2EC4B6" },
  { key: "post_office", side: "south", x: -12, height: 5.2, wall: "#FDEDEA", accent: "#D9473B" },
  { key: "bank", side: "south", x: -6, height: 6, wall: "#ECE9E4", accent: "#5B5F73" },
  { key: "restaurant", side: "south", x: 0, height: 4.6, wall: "#FFF3DD", accent: "#E07B39" },
  { key: "greengrocer", side: "south", x: 6, height: 4.2, wall: "#EEF6EC", accent: "#3D8B4F" },
  { key: "pharmacy", side: "south", x: 12, height: 5, wall: "#EAF5F7", accent: "#2A9D8F" },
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
  { key: "vending_machine", x: 9.2, z: -3.15 },
  { key: "postbox", x: -9.1, z: 3.2 },
  { key: "bus_stop", x: -8.4, z: -3.2 },
  { key: "bicycle", x: -14.4, z: 2.9 },
  { key: "apple", x: 6, z: 2.95 },
  { key: "tree", x: 15, z: -2.4 },
  { key: "tree", x: 15, z: 2.4 },
];

const around = (x: number, z: number, half: number, halfZ = half): Box => ({
  minX: x - half,
  maxX: x + half,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});

/** Street lamps down both pavements. */
export const LAMPS: Point[] = [-9, -3, 3, 9].flatMap((x) => [
  { x, z: STREET.minZ + 0.35 },
  { x, z: STREET.maxZ - 0.35 },
]);

export const STREET_COLLIDERS: Box[] = [
  around(9.2, -3.2, 0.5, 0.45), // vending machine
  around(-9.1, 3.25, 0.3), // postbox
  { minX: -9.4, maxX: -7.2, minZ: STREET.minZ, maxZ: -2.75 }, // bus stop bench and sign
  around(-14.4, 2.95, 0.95, 0.4), // bicycles at the rack
  { minX: 4.7, maxX: 7.3, minZ: 2.35, maxZ: STREET.maxZ }, // the fruit stall
  around(15, -2.4, 0.55),
  around(15, 2.4, 0.55), // the park's trees
  ...LAMPS.map((p) => around(p.x, p.z, 0.15)),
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
