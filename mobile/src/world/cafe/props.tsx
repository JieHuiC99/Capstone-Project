import type { ThreeElements } from "@react-three/fiber";
import { useLayoutEffect, type ReactNode } from "react";
import { BoxGeometry, MeshBasicMaterial } from "three";

import type { CafeWordKey } from "../cafe-state";
import { useModel, type ModelName } from "./models";

type PropProps = {
  model: ModelName;
  position: [number, number, number];
  rotation?: number;
  word?: CafeWordKey;
  scale?: number;
};

/** One furniture model, placed on the floor (or on something, via position y). */
export function Prop({ model, position, rotation = 0, word, scale }: PropProps) {
  const object = useModel(model, scale);
  useLayoutEffect(() => {
    object.userData.word = word;
  }, [object, word]);
  return <primitive object={object} position={position} rotation={[0, rotation, 0]} />;
}

/** A group that teaches a word when tapped (for shapes built in code). */
export function Word({ word, children, ...rest }: { word: CafeWordKey; children: ReactNode } & ThreeElements["group"]) {
  return (
    <group {...rest} userData={{ word }}>
      {children}
    </group>
  );
}

const HIT_GEO = new BoxGeometry(1, 1, 1);
const HIT_MAT = new MeshBasicMaterial();

/**
 * An invisible box a little bigger than a small prop (or around a person), so a cup, a vase or
 * an animated character is as easy to tap as a chair. Raycasting still hits meshes that are
 * not drawn.
 */
export function HitBox({ size: [w, h, d], y = h / 2 }: { size: [number, number, number]; y?: number }) {
  return <mesh geometry={HIT_GEO} material={HIT_MAT} visible={false} position={[0, y, 0]} scale={[w, h, d]} />;
}
