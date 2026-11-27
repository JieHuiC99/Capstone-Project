import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, Object3D, Vector3, type Group, type InstancedMesh } from "three";

import { FrameWindow, type FrameSummary } from "./frame-stats";
import { LotlModel } from "./lotl-model";

/**
 * Phase 1 spike: the Japanese town's station plaza (駅前), built from primitives with flat
 * colours, so it has no textures and no asset files. Repeated props (trees, flower beds,
 * lamps) are InstancedMesh, one draw call per kind. It measures what NFR-PERF-06 needs:
 * time to the first frame, fps percentiles, draw calls and triangles.
 */

export type WorldObject = { id: string; expression: string; reading: string; meaning: string };

export const PLAZA_OBJECTS: Record<string, WorldObject> = {
  station: { id: "station", expression: "駅", reading: "えき", meaning: "station" },
  train: { id: "train", expression: "電車", reading: "でんしゃ", meaning: "train" },
  ticket: { id: "ticket", expression: "切符", reading: "きっぷ", meaning: "ticket" },
  clock: { id: "clock", expression: "時計", reading: "とけい", meaning: "clock" },
  umbrella: { id: "umbrella", expression: "傘", reading: "かさ", meaning: "umbrella" },
  bicycle: { id: "bicycle", expression: "自転車", reading: "じてんしゃ", meaning: "bicycle" },
  tree: { id: "tree", expression: "木", reading: "き", meaning: "tree" },
  flower: { id: "flower", expression: "花", reading: "はな", meaning: "flower" },
};

export type SceneStats = FrameSummary & { calls: number; triangles: number };

type Props = {
  lowDetail: boolean;
  staticCamera: boolean; // reduce motion: a fixed overview camera and no walking
  onFirstFrame: () => void;
  onStats: (stats: SceneStats) => void;
  onTapObject: (object: WorldObject) => void;
};

const C = {
  ground: "#CFE3B4",
  pavement: "#E8E1D6",
  station: "#F2EEE8",
  roof: "#8C4A5A",
  rail: "#7D7D86",
  train: "#E9F1F7",
  trainStripe: "#2EC4B6",
  trunk: "#8B6B4A",
  crown: "#6FAE6A",
  flower: "#FF8FA3",
  lamp: "#4A2F3B",
  machine: "#B83A62",
  clock: "#FFFFFF",
  bike: "#3B6FB6",
  umbrella: "#F2C94C",
};

/** Deterministic pseudo-random positions, so every run draws the same plaza. */
function scatter(count: number, seed: number, keepOut: (x: number, z: number) => boolean) {
  const out: [number, number][] = [];
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  while (out.length < count) {
    const x = (rand() - 0.5) * 30;
    const z = (rand() - 0.5) * 30;
    if (!keepOut(x, z)) out.push([x, z]);
  }
  return out;
}

const onPlazaFloor = (x: number, z: number) => Math.abs(x) < 9 && z > -9 && z < 8;

function Instances({
  positions,
  geometry,
  color,
  y,
  scale = 1,
}: {
  positions: [number, number][];
  geometry: React.ReactNode;
  color: string;
  y: number;
  scale?: number;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    positions.forEach(([x, z], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(scale * (0.85 + ((i * 37) % 30) / 100));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [positions, y, scale]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]}>
      {geometry}
      <meshLambertMaterial color={color} flatShading />
    </instancedMesh>
  );
}

/** A walk loop around the plaza for the benchmark (FR-WORLD-01 movement comes in Phase 3). */
const LOOP = [
  new Vector3(-6, 0, 5),
  new Vector3(6, 0, 5),
  new Vector3(6, 0, -5),
  new Vector3(-6, 0, -5),
];
const WALK_SPEED = 1.6; // m/s

export function StationPlaza({ lowDetail, staticCamera, onFirstFrame, onStats, onTapObject }: Props) {
  const { gl, camera } = useThree();
  const lotl = useRef<Group>(null);
  const frames = useRef(new FrameWindow());
  const firstFrame = useRef(false);
  const sinceReport = useRef(0);
  const walk = useRef({ leg: 0, t: 0 });

  const treeCount = lowDetail ? 14 : 36;
  const flowerCount = lowDetail ? 10 : 28;
  const trees = useMemo(() => scatter(treeCount, 11, onPlazaFloor), [treeCount]);
  const flowers = useMemo(() => scatter(flowerCount, 29, onPlazaFloor), [flowerCount]);
  const lamps = useMemo<[number, number][]>(
    () => [-8, -4, 0, 4, 8].flatMap((x) => [[x, 7.5], [x, -7.5]] as [number, number][]),
    [],
  );

  useFrame((_, delta) => {
    if (!firstFrame.current) {
      firstFrame.current = true;
      onFirstFrame();
    }
    frames.current.push(delta * 1000);

    const body = lotl.current;
    if (body && !staticCamera) {
      const w = walk.current;
      const from = LOOP[w.leg];
      const to = LOOP[(w.leg + 1) % LOOP.length];
      w.t += (delta * WALK_SPEED) / from.distanceTo(to);
      if (w.t >= 1) {
        w.t = 0;
        w.leg = (w.leg + 1) % LOOP.length;
      }
      body.position.lerpVectors(from, to, w.t);
      body.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      body.position.y = Math.abs(Math.sin(w.t * 20)) * 0.06; // a small hop while walking
      camera.position.set(body.position.x, 7, body.position.z + 9);
      camera.lookAt(body.position.x, 0.8, body.position.z);
    } else if (staticCamera) {
      camera.position.set(0, 26, 14);
      camera.lookAt(0, 0, -1);
    }

    sinceReport.current += delta;
    if (sinceReport.current >= 1) {
      sinceReport.current = 0;
      const info = gl.info.render;
      onStats({ ...frames.current.summary(), calls: info.calls, triangles: info.triangles });
    }
  });

  const tap = (id: string) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onTapObject(PLAZA_OBJECTS[id]);
  };

  return (
    <>
      <color attach="background" args={[new Color("#FFE9EF")]} />
      <hemisphereLight args={["#FFFFFF", "#CFE3B4", 1.4]} />
      <directionalLight position={[8, 14, 6]} intensity={1.6} />
      {!lowDetail && <fog attach="fog" args={["#FFE9EF", 25, 55]} />}

      {/* ground and plaza paving */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshLambertMaterial color={C.ground} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -0.5]}>
        <planeGeometry args={[18, 17]} />
        <meshLambertMaterial color={C.pavement} />
      </mesh>

      {/* 駅: the station building at the back of the plaza */}
      <group position={[0, 0, -12]} onClick={tap("station")}>
        <mesh position={[0, 2, 0]}>
          <boxGeometry args={[14, 4, 4]} />
          <meshLambertMaterial color={C.station} flatShading />
        </mesh>
        <mesh position={[0, 4.3, 0]}>
          <boxGeometry args={[15, 0.6, 5]} />
          <meshLambertMaterial color={C.roof} flatShading />
        </mesh>
        <mesh position={[0, 1.2, 2.01]}>
          <planeGeometry args={[3, 2.4]} />
          <meshLambertMaterial color={C.lamp} />
        </mesh>
      </group>

      {/* 電車: a train on the line behind the station */}
      <group position={[0, 0, -16.5]} onClick={tap("train")}>
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[30, 0.1, 1.6]} />
          <meshLambertMaterial color={C.rail} />
        </mesh>
        <mesh position={[3, 1.4, 0]}>
          <boxGeometry args={[12, 2.4, 2.6]} />
          <meshLambertMaterial color={C.train} flatShading />
        </mesh>
        <mesh position={[3, 1.1, 1.31]}>
          <planeGeometry args={[12, 0.3]} />
          <meshLambertMaterial color={C.trainStripe} />
        </mesh>
      </group>

      {/* 切符: ticket machines by the entrance */}
      {[-4, -2.8].map((x) => (
        <mesh key={x} position={[x, 0.9, -9.4]} onClick={tap("ticket")}>
          <boxGeometry args={[1, 1.8, 0.7]} />
          <meshLambertMaterial color={C.machine} flatShading />
        </mesh>
      ))}

      {/* 時計: the plaza clock */}
      <group position={[4, 0, -6]} onClick={tap("clock")}>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 3, 6]} />
          <meshLambertMaterial color={C.lamp} />
        </mesh>
        <mesh position={[0, 3.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.5, 0.5, 0.12, 12]} />
          <meshLambertMaterial color={C.clock} />
        </mesh>
      </group>

      {/* 傘: an umbrella stand */}
      <group position={[-6.5, 0, -8]} onClick={tap("umbrella")}>
        {[-0.2, 0, 0.2].map((x) => (
          <mesh key={x} position={[x, 0.55, 0]} rotation={[0, 0, x]}>
            <coneGeometry args={[0.12, 1.1, 6]} />
            <meshLambertMaterial color={C.umbrella} flatShading />
          </mesh>
        ))}
      </group>

      {/* 自転車: parked bicycles */}
      {[6.5, 7.5].map((x) => (
        <group key={x} position={[x, 0, -2]} onClick={tap("bicycle")}>
          {[-0.45, 0.45].map((z) => (
            <mesh key={z} position={[0, 0.35, z]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.32, 0.04, 4, 10]} />
              <meshLambertMaterial color={C.bike} />
            </mesh>
          ))}
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[0.06, 0.06, 0.9]} />
            <meshLambertMaterial color={C.bike} />
          </mesh>
        </group>
      ))}

      {/* 木 and 花: instanced, one draw call per kind */}
      <group onClick={tap("tree")}>
        <Instances
          positions={trees}
          y={0.7}
          color={C.trunk}
          geometry={<cylinderGeometry args={[0.15, 0.2, 1.4, 5]} />}
        />
        <Instances
          positions={trees}
          y={2.1}
          color={C.crown}
          geometry={<coneGeometry args={[1, 2.2, 6]} />}
        />
      </group>
      <group onClick={tap("flower")}>
        <Instances
          positions={flowers}
          y={0.15}
          color={C.flower}
          geometry={<dodecahedronGeometry args={[0.35, 0]} />}
        />
      </group>
      <Instances
        positions={lamps}
        y={1.5}
        color={C.lamp}
        geometry={<cylinderGeometry args={[0.06, 0.06, 3, 5]} />}
      />

      <LotlModel ref={lotl} />
    </>
  );
}
