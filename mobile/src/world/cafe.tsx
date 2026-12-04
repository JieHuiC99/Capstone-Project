import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Color, Vector3, type Group } from "three";

import type { CafeProgress, WorldObject } from "./cafe-state";
import { LotlModel } from "./lotl-model";

/**
 * The café roleplay as a small low-poly room built from primitives with flat colours, like the
 * station-plaza spike: no textures or asset files. A fixed isometric-style camera looks at a
 * counter with a barista, a menu board, a cake display and two tables. The roleplay drives it:
 * each partner reply makes the barista bob and show a speech bubble, Lotl walks between the
 * counter and a table as the scenario's state changes, and on completion a cup appears on the
 * table and Lotl cheers.
 */

type Props = CafeProgress & {
  words: Record<"menu" | "cup" | "cake", WorldObject>;
  staticScene: boolean; // reduce motion: no bobbing, walking or cheering
  onFirstFrame?: () => void;
  onTapObject: (object: WorldObject) => void;
};

const C = {
  background: "#FFE9EF",
  floor: "#E9D8C4",
  wall: "#FBF3EA",
  wallSide: "#F3E4D6",
  counter: "#8B5E3C",
  counterTop: "#F2EEE8",
  apron: "#2EC4B6",
  skin: "#F6D2B8",
  hat: "#4A2F3B",
  board: "#3E4A3D",
  boardFrame: "#8B5E3C",
  chalk: "#FFFFFF",
  table: "#C99A6B",
  chair: "#8C4A5A",
  cake: "#FFF4D6",
  cream: "#FF8FA3",
  cup: "#FFFFFF",
  coffee: "#6B4226",
  glass: "#DDF3F7",
};

/** Where Lotl stands at each spot, and where it looks. */
const SPOTS = {
  counter: { at: new Vector3(-1, 0, -1.2), face: Math.PI },
  table: { at: new Vector3(1.5, 0, 1.3), face: Math.PI / 2 },
};
const WALK_SPEED = 1.4; // m/s
const TALK_SECONDS = 1.6;

const CAMERA_AT = new Vector3(7, 7.5, 9);
const LOOK_AT = new Vector3(0, 0.6, 0);

export function CafeScene({
  spot,
  partnerTurns,
  completed,
  words,
  staticScene,
  onFirstFrame,
  onTapObject,
}: Props) {
  const { camera } = useThree();
  const lotl = useRef<Group>(null);
  const barista = useRef<Group>(null);
  const bubble = useRef<Group>(null);
  const firstFrame = useRef(false);
  const talkUntil = useRef(0);
  const clock = useRef(0);
  const seenTurns = useRef(partnerTurns);

  // A new partner reply: the barista talks for a moment.
  useEffect(() => {
    if (partnerTurns > seenTurns.current) talkUntil.current = clock.current + TALK_SECONDS;
    seenTurns.current = partnerTurns;
  }, [partnerTurns]);

  useEffect(() => {
    camera.position.copy(CAMERA_AT);
    camera.lookAt(LOOK_AT);
  }, [camera]);

  // Start Lotl where the scenario already is, so reopening a roleplay does not walk it in.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || !lotl.current) return;
    placed.current = true;
    const { at, face } = SPOTS[spot];
    lotl.current.position.set(at.x, 0, at.z);
    lotl.current.rotation.y = face;
  }, [spot]);

  useFrame((_, delta) => {
    if (!firstFrame.current) {
      firstFrame.current = true;
      onFirstFrame?.();
    }
    clock.current += delta;
    const t = clock.current;

    // Barista: bob and show the speech bubble while talking.
    const talking = t < talkUntil.current;
    if (barista.current) {
      barista.current.position.y = talking && !staticScene ? Math.abs(Math.sin(t * 12)) * 0.08 : 0;
      barista.current.rotation.z = talking && !staticScene ? Math.sin(t * 6) * 0.05 : 0;
    }
    if (bubble.current) bubble.current.visible = talking;

    // Lotl: walk to the current spot, then idle or cheer there.
    const body = lotl.current;
    if (!body) return;
    const target = SPOTS[spot];
    const flat = new Vector3(body.position.x, 0, body.position.z);
    const gap = target.at.distanceTo(flat);
    if (staticScene || gap < 0.02) {
      body.position.set(target.at.x, 0, target.at.z);
      body.rotation.y = completed && !staticScene ? body.rotation.y + delta * 4 : target.face;
      body.position.y = completed && !staticScene ? Math.abs(Math.sin(t * 6)) * 0.35 : 0;
    } else {
      const step = Math.min(gap, delta * WALK_SPEED);
      const dir = target.at.clone().sub(flat).normalize();
      body.position.x += dir.x * step;
      body.position.z += dir.z * step;
      body.position.y = Math.abs(Math.sin(t * 14)) * 0.06; // a small hop while walking
      body.rotation.y = Math.atan2(dir.x, dir.z);
    }
  });

  const tap = (object: WorldObject) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onTapObject(object);
  };

  return (
    <>
      <color attach="background" args={[new Color(C.background)]} />
      <hemisphereLight args={["#FFFFFF", C.floor, 1.5]} />
      <directionalLight position={[6, 10, 6]} intensity={1.4} />

      {/* floor and two walls */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshLambertMaterial color={C.floor} />
      </mesh>
      <mesh position={[0, 1.75, -4]}>
        <boxGeometry args={[10, 3.5, 0.2]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      <mesh position={[-5, 1.75, 0]}>
        <boxGeometry args={[0.2, 3.5, 8]} />
        <meshLambertMaterial color={C.wallSide} />
      </mesh>

      {/* counter */}
      <mesh position={[-1, 0.5, -2.4]}>
        <boxGeometry args={[4, 1, 0.8]} />
        <meshLambertMaterial color={C.counter} flatShading />
      </mesh>
      <mesh position={[-1, 1.04, -2.4]}>
        <boxGeometry args={[4.2, 0.08, 1]} />
        <meshLambertMaterial color={C.counterTop} />
      </mesh>

      {/* cake display on the counter */}
      <group position={[0.4, 1.08, -2.3]} onClick={tap(words.cake)}>
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.3, 10]} />
          <meshLambertMaterial color={C.cake} flatShading />
        </mesh>
        <mesh position={[0, 0.33, 0]}>
          <sphereGeometry args={[0.07, 6, 4]} />
          <meshLambertMaterial color={C.cream} />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.32, 0.32, 0.5, 10, 1, true]} />
          <meshLambertMaterial color={C.glass} transparent opacity={0.35} />
        </mesh>
      </group>

      {/* barista behind the counter */}
      <group position={[-1.6, 0, -3.2]}>
        <group ref={barista}>
          <mesh position={[0, 0.75, 0]}>
            <capsuleGeometry args={[0.3, 0.7, 3, 8]} />
            <meshLambertMaterial color={C.apron} flatShading />
          </mesh>
          <mesh position={[0, 1.55, 0]}>
            <sphereGeometry args={[0.28, 10, 8]} />
            <meshLambertMaterial color={C.skin} flatShading />
          </mesh>
          {[-0.1, 0.1].map((x) => (
            <mesh key={x} position={[x, 1.6, 0.26]}>
              <sphereGeometry args={[0.035, 6, 4]} />
              <meshBasicMaterial color={C.hat} />
            </mesh>
          ))}
          <mesh position={[0, 1.82, 0]}>
            <cylinderGeometry args={[0.24, 0.28, 0.14, 10]} />
            <meshLambertMaterial color={C.hat} />
          </mesh>
          {/* speech bubble, shown while the barista talks */}
          <group ref={bubble} position={[0.55, 2.25, 0.2]} visible={false}>
            <mesh>
              <sphereGeometry args={[0.26, 10, 8]} />
              <meshBasicMaterial color={C.chalk} />
            </mesh>
            {[-0.1, 0, 0.1].map((x) => (
              <mesh key={x} position={[x, 0, 0.25]}>
                <sphereGeometry args={[0.035, 6, 4]} />
                <meshBasicMaterial color={C.hat} />
              </mesh>
            ))}
          </group>
        </group>
      </group>

      {/* menu board on the back wall */}
      <group position={[2.4, 2.2, -3.85]} onClick={tap(words.menu)}>
        <mesh>
          <boxGeometry args={[2.2, 1.4, 0.08]} />
          <meshLambertMaterial color={C.boardFrame} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[2, 1.2]} />
          <meshLambertMaterial color={C.board} />
        </mesh>
        {[0.35, 0.05, -0.25].map((y, i) => (
          <mesh key={y} position={[-0.15 + i * 0.05, y, 0.06]}>
            <planeGeometry args={[1.3 - i * 0.2, 0.08]} />
            <meshBasicMaterial color={C.chalk} />
          </mesh>
        ))}
      </group>

      {/* two tables with chairs */}
      {[
        [2.5, 1.3],
        [-2.6, 1.6],
      ].map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <mesh position={[0, 0.72, 0]}>
            <cylinderGeometry args={[0.6, 0.6, 0.06, 12]} />
            <meshLambertMaterial color={C.table} flatShading />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <cylinderGeometry args={[0.06, 0.1, 0.72, 6]} />
            <meshLambertMaterial color={C.counter} />
          </mesh>
          <mesh position={[0.85, 0.25, 0]}>
            <boxGeometry args={[0.4, 0.5, 0.4]} />
            <meshLambertMaterial color={C.chair} flatShading />
          </mesh>
        </group>
      ))}

      {/* on completion: the coffee arrives at Lotl's table */}
      {completed && (
        <group position={[2.3, 0.75, 1.3]} onClick={tap(words.cup)}>
          <mesh position={[0, 0.12, 0]}>
            <cylinderGeometry args={[0.12, 0.09, 0.24, 10]} />
            <meshLambertMaterial color={C.cup} flatShading />
          </mesh>
          <mesh position={[0, 0.235, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.11, 10]} />
            <meshLambertMaterial color={C.coffee} />
          </mesh>
          <mesh position={[0.14, 0.12, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.06, 0.02, 4, 8]} />
            <meshLambertMaterial color={C.cup} />
          </mesh>
        </group>
      )}

      <LotlModel ref={lotl} scale={0.9} />
    </>
  );
}
