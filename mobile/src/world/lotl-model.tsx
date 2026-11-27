import { forwardRef } from "react";
import type { Group } from "three";

import { palette } from "@/theme";

/**
 * Placeholder Lotl for the 3D world, built from primitives so it needs no asset file:
 * a pink body and head, coral gills and the teal speech-bubble badge (docs/brand/README.md).
 * About 1 m tall. A modelled GLB can replace it later behind the same component.
 */
export const LotlModel = forwardRef<Group, { scale?: number }>(function LotlModel(
  { scale = 1 },
  ref,
) {
  const gills = [-1, 1].flatMap((side) =>
    [0.18, 0, -0.18].map((dy, i) => ({ side, dy, key: `${side}-${i}` })),
  );
  return (
    <group ref={ref} scale={scale}>
      {/* body */}
      <mesh position={[0, 0.35, 0]}>
        <capsuleGeometry args={[0.28, 0.35, 3, 8]} />
        <meshLambertMaterial color={palette.lotlPink} flatShading />
      </mesh>
      {/* head */}
      <mesh position={[0, 0.85, 0.05]}>
        <sphereGeometry args={[0.34, 10, 8]} />
        <meshLambertMaterial color={palette.lotlPink} flatShading />
      </mesh>
      {/* eyes */}
      {[-0.13, 0.13].map((x) => (
        <mesh key={x} position={[x, 0.9, 0.36]}>
          <sphereGeometry args={[0.045, 6, 4]} />
          <meshBasicMaterial color={palette.ink} />
        </mesh>
      ))}
      {/* gills: three coral fronds each side */}
      {gills.map(({ side, dy, key }) => (
        <mesh
          key={key}
          position={[side * 0.36, 0.92 + dy, 0]}
          rotation={[0, 0, side * (-1.1 + dy)]}
        >
          <coneGeometry args={[0.06, 0.26, 5]} />
          <meshLambertMaterial color={palette.lotlCoral} flatShading />
        </mesh>
      ))}
      {/* teal speech-bubble badge */}
      <mesh position={[0, 0.45, 0.27]}>
        <cylinderGeometry args={[0.09, 0.09, 0.03, 8]} />
        <meshLambertMaterial color={palette.lotlTeal} />
      </mesh>
      {/* tail */}
      <mesh position={[0, 0.2, -0.38]} rotation={[-1.2, 0, 0]}>
        <coneGeometry args={[0.14, 0.45, 5]} />
        <meshLambertMaterial color={palette.lotlPink} flatShading />
      </mesh>
    </group>
  );
});
