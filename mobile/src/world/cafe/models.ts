import { useLoader } from "@react-three/fiber";
import { Asset } from "expo-asset";
import { useMemo } from "react";
import { Platform } from "react-native";
import { Box3, Group, Vector3, type Object3D } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

/**
 * The café's glTF models (Kenney, CC0: see assets/world/cafe/CREDITS.md). Kenney's furniture
 * is modelled at about half size (a chair is 0.47 units tall), so it is drawn at FURNITURE_SCALE.
 */
export const FURNITURE_SCALE = 2;

/* eslint-disable @typescript-eslint/no-require-imports */
export const MODELS = {
  bar: require("../../../assets/world/cafe/furniture/kitchenBar.glb"),
  barEnd: require("../../../assets/world/cafe/furniture/kitchenBarEnd.glb"),
  coffeeMachine: require("../../../assets/world/cafe/furniture/kitchenCoffeeMachine.glb"),
  cabinet: require("../../../assets/world/cafe/furniture/kitchenCabinet.glb"),
  cabinetUpper: require("../../../assets/world/cafe/furniture/kitchenCabinetUpper.glb"),
  fridge: require("../../../assets/world/cafe/furniture/kitchenFridgeSmall.glb"),
  stool: require("../../../assets/world/cafe/furniture/stoolBar.glb"),
  tableRound: require("../../../assets/world/cafe/furniture/tableRound.glb"),
  chair: require("../../../assets/world/cafe/furniture/chairCushion.glb"),
  plant: require("../../../assets/world/cafe/furniture/pottedPlant.glb"),
  plantSmall: require("../../../assets/world/cafe/furniture/plantSmall1.glb"),
  wallWindow: require("../../../assets/world/cafe/furniture/wallWindow.glb"),
  rug: require("../../../assets/world/cafe/furniture/rugRound.glb"),
  bookcase: require("../../../assets/world/cafe/furniture/bookcaseOpenLow.glb"),
  books: require("../../../assets/world/cafe/furniture/books.glb"),
  bin: require("../../../assets/world/cafe/furniture/trashcan.glb"),
  coatRack: require("../../../assets/world/cafe/furniture/coatRackStanding.glb"),
  sofa: require("../../../assets/world/cafe/furniture/loungeSofa.glb"),
  coffeeTable: require("../../../assets/world/cafe/furniture/tableCoffee.glb"),
  ceilingFan: require("../../../assets/world/cafe/furniture/ceilingFan.glb"),
  lampWall: require("../../../assets/world/cafe/furniture/lampWall.glb"),
  floorLamp: require("../../../assets/world/cafe/furniture/lampRoundFloor.glb"),
  plantSmall2: require("../../../assets/world/cafe/furniture/plantSmall2.glb"),
  plantSmall3: require("../../../assets/world/cafe/furniture/plantSmall3.glb"),
  bench: require("../../../assets/world/cafe/furniture/benchCushion.glb"),
  loungeChair: require("../../../assets/world/cafe/furniture/loungeChair.glb"),
  glassTable: require("../../../assets/world/cafe/furniture/tableCoffeeGlass.glb"),
  pillow: require("../../../assets/world/cafe/furniture/pillow.glb"),
  doormat: require("../../../assets/world/cafe/furniture/rugDoormat.glb"),
  sink: require("../../../assets/world/cafe/furniture/kitchenSink.glb"),
  microwave: require("../../../assets/world/cafe/furniture/kitchenMicrowave.glb"),
  cabinetUpperDouble: require("../../../assets/world/cafe/furniture/kitchenCabinetUpperDouble.glb"),
  laptop: require("../../../assets/world/cafe/furniture/laptop.glb"),
  bookcaseTall: require("../../../assets/world/cafe/furniture/bookcaseOpen.glb"),
  sideTable: require("../../../assets/world/cafe/furniture/sideTable.glb"),
  barista: require("../../../assets/world/cafe/characters/character-female-a.glb"),
  yuki: require("../../../assets/world/cafe/characters/character-female-d.glb"),
  ken: require("../../../assets/world/cafe/characters/character-male-b.glb"),
  // 14 Dec: Lotl Street's own people and things (Kenney Mini Characters, Car Kit, City Kit
  // Commercial and Nature Kit, CC0: see assets/world/street/CREDITS.md).
  grocer: require("../../../assets/world/street/characters/character-worker.glb"),
  hanaModel: require("../../../assets/world/street/characters/character-female-b.glb"),
  stranger: require("../../../assets/world/street/characters/character-male-c.glb"),
  walkerA: require("../../../assets/world/street/characters/character-female-c.glb"),
  walkerB: require("../../../assets/world/street/characters/character-male-e.glb"),
  walkerC: require("../../../assets/world/street/characters/character-female-e.glb"),
  delivery: require("../../../assets/world/street/cars/delivery.glb"),
  cone: require("../../../assets/world/street/cars/cone.glb"),
  parasol: require("../../../assets/world/street/city/detail-parasol-a.glb"),
  bush: require("../../../assets/world/street/nature/plant_bushDetailed.glb"),
  bushLarge: require("../../../assets/world/street/nature/plant_bushLarge.glb"),
  flowersRed: require("../../../assets/world/street/nature/flower_redA.glb"),
  flowersYellow: require("../../../assets/world/street/nature/flower_yellowA.glb"),
  potLarge: require("../../../assets/world/street/nature/pot_large.glb"),
} as const;
/* eslint-enable @typescript-eslint/no-require-imports */

export type ModelName = keyof typeof MODELS;

/**
 * What the loader is given for a bundled model. On Android, R3F's native build resolves a
 * require() module id through expo-asset itself; on web the bundler serves it at Asset.uri.
 */
export function modelSource(mod: number | string): string {
  if (Platform.OS !== "web") return mod as unknown as string;
  return typeof mod === "string" ? mod : Asset.fromModule(mod).uri;
}

/**
 * A fresh copy of a model, re-centred so its footprint is centred on the origin and its base
 * sits on y = 0, then scaled. Geometry and materials are shared with the cached original.
 */
export function placeable(source: Object3D, scale: number, skinned = false): Group {
  const copy = skinned ? cloneSkinned(source) : source.clone(true);
  const box = new Box3().setFromObject(copy);
  const centre = box.getCenter(new Vector3());
  copy.position.set(-centre.x, -box.min.y, -centre.z);
  const holder = new Group();
  holder.add(copy);
  holder.scale.setScalar(scale);
  return holder;
}

/** Loads (once, cached by R3F) and returns a placeable copy of a named model. Suspends. */
export function useModel(name: ModelName, scale = FURNITURE_SCALE): Group {
  const gltf = useLoader(GLTFLoader, modelSource(MODELS[name])) as GLTF;
  return useMemo(() => placeable(gltf.scene, scale), [gltf, scale]);
}

/** Starts loading every model at once, so the café appears in one go instead of piece by piece. */
export function preloadModels() {
  for (const mod of Object.values(MODELS)) useLoader.preload(GLTFLoader, modelSource(mod));
}
