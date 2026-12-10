import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  type Group,
  type InstancedMesh,
} from "three";

import { ROOM, TABLES } from "./layout";
import { HitBox, Prop, Word } from "./props";

/**
 * The café's small things, built from simple shapes: what is on the tables and the counter,
 * pictures on the walls, the string of bulbs over the counter and the ceiling fans. Geometry
 * and materials are made once and shared by every copy, which keeps the phone's draw work low.
 */

const lambert = (color: string, extra: Partial<MeshLambertMaterial> = {}) =>
  Object.assign(new MeshLambertMaterial({ color }), extra);

const GEO = {
  saucer: new CylinderGeometry(0.09, 0.08, 0.015, 14),
  cup: new CylinderGeometry(0.055, 0.045, 0.08, 12),
  drink: new CircleGeometry(0.05, 12),
  handle: new TorusGeometry(0.025, 0.008, 5, 8),
  plate: new CylinderGeometry(0.13, 0.11, 0.015, 16),
  croissant: new TorusGeometry(0.05, 0.028, 6, 10, Math.PI * 1.3),
  spoon: new BoxGeometry(0.014, 0.006, 0.13),
  pot: new CylinderGeometry(0.04, 0.045, 0.07, 10),
  lid: new SphereGeometry(0.042, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  napkins: new BoxGeometry(0.1, 0.08, 0.04),
  vase: new CylinderGeometry(0.035, 0.05, 0.16, 10),
  stem: new CylinderGeometry(0.006, 0.006, 0.2, 4),
  bloom: new SphereGeometry(0.035, 8, 6),
  bulb: new SphereGeometry(0.045, 8, 6),
  frame: new BoxGeometry(1, 1, 0.04),
  canvas: new PlaneGeometry(1, 1),
  jar: new CylinderGeometry(0.07, 0.07, 0.18, 12),
  coin: new CylinderGeometry(0.025, 0.025, 0.008, 10),
  paperCup: new CylinderGeometry(0.06, 0.045, 0.12, 12),
};

const MAT = {
  china: lambert("#FFFFFF"),
  coffee: lambert("#6B4226"),
  pastry: lambert("#E0A75E"),
  metal: lambert("#C9CED6"),
  pot: lambert("#7FB7BE"),
  vase: lambert("#5B8DEF"),
  stem: lambert("#4E9F3D"),
  blooms: [lambert("#FF8FA3"), lambert("#F2C94C"), lambert("#E85D5D")],
  bulb: new MeshBasicMaterial({ color: "#FFE7A3" }),
  cable: lambert("#3A3A3A"),
  frame: lambert("#6E4A2F"),
  art: [lambert("#BFE3F2"), lambert("#F7D9C4"), lambert("#D9F2D0")],
  hill: [lambert("#6DBE6A"), lambert("#E8916B"), lambert("#5B8DEF")],
  sun: lambert("#F2C94C"),
  till: lambert("#4A4F57"),
  screen: lambert("#9FE3D0"),
  glass: lambert("#DDF3F7", { transparent: true, opacity: 0.45 }),
  gold: lambert("#E8C547"),
  kraft: lambert("#C89B6D"),
  sleeve: lambert("#2F7D5B"),
};

type XZ = [number, number];

function CupOnSaucer({ at }: { at: XZ }) {
  return (
    <Word word="cup" position={[at[0], 0, at[1]]}>
      <HitBox size={[0.17, 0.14, 0.17]} />
      <mesh geometry={GEO.saucer} material={MAT.china} position={[0, 0.0075, 0]} />
      <mesh geometry={GEO.cup} material={MAT.china} position={[0, 0.055, 0]} />
      <mesh geometry={GEO.drink} material={MAT.coffee} position={[0, 0.0955, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={GEO.handle} material={MAT.china} position={[0.062, 0.058, 0]} />
      <Word word="spoon" position={[-0.02, 0.018, 0.085]} rotation={[0, 1.2, 0]}>
        <HitBox size={[0.06, 0.04, 0.16]} y={0} />
        <mesh geometry={GEO.spoon} material={MAT.metal} />
      </Word>
    </Word>
  );
}

function PlateWithBread({ at }: { at: XZ }) {
  return (
    <Word word="plate" position={[at[0], 0, at[1]]}>
      <HitBox size={[0.3, 0.03, 0.3]} />
      <mesh geometry={GEO.plate} material={MAT.china} position={[0, 0.0075, 0]} />
      <Word word="bread" position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, 0.6]}>
        <HitBox size={[0.17, 0.17, 0.1]} y={0} />
        <mesh geometry={GEO.croissant} material={MAT.pastry} />
      </Word>
    </Word>
  );
}

function SugarPot({ at }: { at: XZ }) {
  return (
    <Word word="sugar" position={[at[0], 0, at[1]]}>
      <HitBox size={[0.13, 0.13, 0.13]} />
      <mesh geometry={GEO.pot} material={MAT.pot} position={[0, 0.035, 0]} />
      <mesh geometry={GEO.lid} material={MAT.pot} position={[0, 0.068, 0]} />
    </Word>
  );
}

function Napkins({ at }: { at: XZ }) {
  return <mesh geometry={GEO.napkins} material={MAT.china} position={[at[0], 0.04, at[1]]} />;
}

function Vase({ at, colour = 0 }: { at: XZ; colour?: number }) {
  return (
    <Word word="flower" position={[at[0], 0, at[1]]}>
      <HitBox size={[0.16, 0.38, 0.16]} />
      <mesh geometry={GEO.vase} material={MAT.vase} position={[0, 0.08, 0]} />
      {[-0.03, 0, 0.03].map((x, i) => (
        <group key={x} position={[x, 0.2, (i - 1) * 0.015]} rotation={[0, 0, -x * 4]}>
          <mesh geometry={GEO.stem} material={MAT.stem} position={[0, 0, 0]} />
          <mesh geometry={GEO.bloom} material={MAT.blooms[(colour + i) % 3]} position={[0, 0.11, 0]} />
        </group>
      ))}
    </Word>
  );
}

type Setting = { cups?: XZ[]; plate?: XZ; sugar?: XZ; napkins?: XZ; vase?: XZ; colour?: number };

/**
 * What is on each table, in the same order as TABLES (Lotl's table already has its water).
 * The last two tables were cleared in Phase 4 to cut draw calls; their cups, plates, sugar and
 * flowers repeated words the first three tables already teach.
 */
const SETTINGS: Setting[] = [
  { cups: [[-0.3, 0.1]], plate: [0.05, 0.2], sugar: [0.25, -0.2], napkins: [0, -0.25] },
  { cups: [[-0.3, 0.05], [0.3, -0.05]], vase: [0, 0], sugar: [0.05, 0.3], colour: 1 },
  { plate: [-0.2, -0.15], vase: [0, 0.3], colour: 2 },
];

const TABLE_TOP = 0.735;

export function TableSettings() {
  return (
    <>
      {TABLES.map((t, i) => {
        const s = SETTINGS[i] ?? {};
        return (
          <group key={i} position={[t.x, TABLE_TOP, t.z]}>
            {s.cups?.map((c) => <CupOnSaucer key={c.join()} at={c} />)}
            {s.plate && <PlateWithBread at={s.plate} />}
            {s.sugar && <SugarPot at={s.sugar} />}
            {s.napkins && <Napkins at={s.napkins} />}
            {s.vase && <Vase at={s.vase} colour={s.colour} />}
          </group>
        );
      })}
    </>
  );
}

const COUNTER_TOP = 0.86;

/** The till, tip jar, milk jug and paper cups on the counter. */
export function CounterItems() {
  return (
    <group position={[0, COUNTER_TOP, 0]}>
      <Word word="register" position={[-2.7, 0, -2.66]}>
        <HitBox size={[0.44, 0.34, 0.36]} />
        <mesh geometry={GEO.frame} material={MAT.till} position={[0, 0.06, 0]} scale={[0.36, 0.12, 7]} />
        <mesh geometry={GEO.frame} material={MAT.till} position={[0, 0.2, -0.06]} rotation={[-0.35, 0, 0]} scale={[0.3, 0.18, 1]} />
        <mesh geometry={GEO.canvas} material={MAT.screen} position={[0, 0.205, -0.035]} rotation={[-0.35, 0, 0]} scale={[0.24, 0.13, 1]} />
      </Word>
      <Word word="money" position={[-3.05, 0, -2.48]}>
        <HitBox size={[0.2, 0.24, 0.2]} />
        <mesh geometry={GEO.jar} material={MAT.glass} position={[0, 0.09, 0]} />
        {[0.01, 0.02, 0.03, 0.04].map((y, i) => (
          <mesh key={y} geometry={GEO.coin} material={MAT.gold} position={[(i % 2) * 0.02 - 0.01, y, 0]} />
        ))}
      </Word>
      <Word word="milk" position={[-1.6, 0, -2.72]}>
        <HitBox size={[0.18, 0.18, 0.18]} />
        <mesh geometry={GEO.pot} material={MAT.metal} position={[0, 0.05, 0]} scale={[1.1, 1.4, 1.1]} />
        <mesh geometry={GEO.handle} material={MAT.metal} position={[0.05, 0.06, 0]} rotation={[0, 0, 0]} />
      </Word>
      <Word word="cup" position={[-3.6, 0, -2.66]}>
        <HitBox size={[0.18, 0.3, 0.18]} />
        {[0, 0.035, 0.07, 0.105].map((y) => (
          <mesh key={y} geometry={GEO.paperCup} material={MAT.kraft} position={[0, 0.06 + y, 0]} />
        ))}
        <mesh geometry={GEO.paperCup} material={MAT.sleeve} position={[0, 0.06, 0]} scale={[1.03, 0.4, 1.03]} />
      </Word>
    </group>
  );
}

type Picture = { position: [number, number, number]; rotation: number; size: [number, number]; art: number };

const PICTURES: Picture[] = [
  { position: [ROOM.maxX - 0.03, 1.95, 1.0], rotation: -Math.PI / 2, size: [0.8, 0.6], art: 0 },
  { position: [-1.6, 1.85, ROOM.maxZ - 0.03], rotation: Math.PI, size: [0.7, 0.9], art: 1 },
  { position: [-4.5, 1.85, ROOM.maxZ - 0.03], rotation: Math.PI, size: [0.9, 0.6], art: 2 },
  { position: [ROOM.minX + 0.03, 1.85, -1.5], rotation: Math.PI / 2, size: [0.7, 0.5], art: 1 },
];

/** Little framed landscapes: a sky, a hill and a sun. */
export function Pictures() {
  return (
    <>
      {PICTURES.map(({ position, rotation, size: [w, h], art }) => (
        <Word key={position.join()} word="picture" position={position} rotation={[0, rotation, 0]}>
          <mesh geometry={GEO.frame} material={MAT.frame} scale={[w, h, 1]} />
          <mesh geometry={GEO.canvas} material={MAT.art[art]} position={[0, 0, 0.022]} scale={[w - 0.1, h - 0.1, 1]} />
          <mesh geometry={GEO.bloom} material={MAT.hill[art]} position={[-w * 0.12, -h * 0.45, 0.024]} scale={[w * 9, h * 6, 0.1]} />
          <mesh geometry={GEO.bloom} material={MAT.sun} position={[w * 0.25, h * 0.22, 0.025]} scale={[1.6, 1.6, 0.1]} />
        </Word>
      ))}
    </>
  );
}

const BULBS = 14;

/** A sagging string of warm bulbs over the counter, as one instanced draw. */
export function StringLights() {
  const bulbs = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new Matrix4();
    for (let i = 0; i < BULBS; i++) {
      const t = i / (BULBS - 1);
      m.makeTranslation(-5.7 + t * 6.1, 2.78 - Math.sin(t * Math.PI) * 0.18, -2.45);
      bulbs.current?.setMatrixAt(i, m);
    }
    if (bulbs.current) bulbs.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group userData={{ word: "lamp" }}>
      <instancedMesh ref={bulbs} args={[GEO.bulb, MAT.bulb, BULBS]} />
    </group>
  );
}

const FANS: [number, number][] = [
  [0.5, 0.8],
  [4.2, -0.2],
];

function Fan({ at, spin }: { at: [number, number]; spin: boolean }) {
  const rotor = useRef<Group>(null);
  useFrame((_, delta) => {
    if (spin && rotor.current) rotor.current.rotation.y += Math.min(delta, 0.1) * 1.6;
  });
  return (
    <group ref={rotor} position={[at[0], ROOM.height - 0.27, at[1]]}>
      <Prop model="ceilingFan" position={[0, 0, 0]} word="fan" />
    </group>
  );
}

export function CeilingFans({ spin }: { spin: boolean }) {
  return (
    <>
      {FANS.map((at) => (
        <Fan key={at.join()} at={at} spin={spin} />
      ))}
    </>
  );
}
