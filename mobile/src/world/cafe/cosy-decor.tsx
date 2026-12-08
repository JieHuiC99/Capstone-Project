import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Euler,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  RingGeometry,
  SphereGeometry,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { ROOM, TABLES } from "./layout";
import { HitBox, Word } from "./props";

/**
 * The café's cute touches, all built in code (no image or model files): pastel wall trim and
 * bunting, warm pendant lamps over the tables, soft rugs, potted and hanging plants, a cake
 * display case, a chalkboard menu with doodles, and a cat asleep on the window seat.
 *
 * Each object is described as a list of parts (a shared shape, a shared material and where it
 * goes), then "baked": the parts that share a material are merged into one mesh. A cake case of
 * sixty little shapes is drawn in about a dozen draw calls, which keeps the phone's frame rate up.
 * No extra lights and no shadows: the lamps glow with flat colours and soft additive halos.
 */

type Vec = [number, number, number];
type Part = { geo: BufferGeometry; mat: Material; m: Matrix4 };

const noRaycast = () => {};

// ---------------------------------------------------------------------------------------------
// shapes, materials and the baker

const GEO = {
  box: new BoxGeometry(1, 1, 1),
  plane: new PlaneGeometry(1, 1),
  cyl: new CylinderGeometry(1, 1, 1, 14),
  rod: new CylinderGeometry(1, 1, 1, 6),
  taper: new CylinderGeometry(1, 0.78, 1, 16),
  ball: new SphereGeometry(1, 10, 6),
  bead: new SphereGeometry(1, 6, 4),
  blob: new IcosahedronGeometry(1, 0),
  dome: new SphereGeometry(1, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  bowl: new SphereGeometry(1, 12, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  cone: new ConeGeometry(1, 1, 10),
  blade: new ConeGeometry(1, 1, 4),
  disc: new CircleGeometry(1, 24),
  flag: new CircleGeometry(1, 3),
  scallop: new CircleGeometry(1, 8, Math.PI, Math.PI),
  ring: new RingGeometry(0.72, 0.82, 40),
  rim: new TorusGeometry(1, 0.06, 4, 20),
  arc: new TorusGeometry(1, 0.22, 4, 10, Math.PI),
};

const lamberts = new Map<string, MeshLambertMaterial>();
/** One shared Lambert material per colour, so equal colours merge into one draw. */
const paint = (colour: string) => {
  let m = lamberts.get(colour);
  if (!m) {
    m = new MeshLambertMaterial({ color: colour });
    lamberts.set(colour, m);
  }
  return m;
};
const basics = new Map<string, MeshBasicMaterial>();
/** Flat colour that ignores lighting: chalk, bulbs, the lit inside of a lamp shade. */
const flat = (colour: string) => {
  let m = basics.get(colour);
  if (!m) {
    m = new MeshBasicMaterial({ color: colour });
    basics.set(colour, m);
  }
  return m;
};

const PASTEL = {
  pink: "#F7B7C8",
  mint: "#A8DCC8",
  butter: "#F9DF8C",
  lavender: "#C9B8EA",
  peach: "#F9C3A0",
  sky: "#A9D3F0",
  cream: "#FFF8F0",
};
const GREENS = ["#6CBF7A", "#8FD49A", "#58A86B"];

/** A soft round glow, drawn into a tiny texture in code. */
function glowTexture() {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const i = (y * n + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.max(0, 1 - d) ** 2);
    }
  }
  const tex = new DataTexture(data, n, n, RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}
const GLOW = glowTexture();

const MAT = {
  halo: new SpriteMaterial({
    map: GLOW,
    color: "#FFD27A",
    transparent: true,
    opacity: 0.7,
    blending: AdditiveBlending,
    depthWrite: false,
  }),
  pool: new MeshBasicMaterial({
    map: GLOW,
    color: "#FFDFA0",
    transparent: true,
    opacity: 0.32,
    blending: AdditiveBlending,
    depthWrite: false,
  }),
  shadeInside: new MeshBasicMaterial({ color: "#FFF1CF", side: BackSide }),
  glass: new MeshLambertMaterial({ color: "#E6F7FA", transparent: true, opacity: 0.22, depthWrite: false }),
  flags: [PASTEL.pink, PASTEL.mint, PASTEL.butter, PASTEL.lavender, PASTEL.peach, PASTEL.sky].map(
    (c) => new MeshLambertMaterial({ color: c, side: DoubleSide }),
  ),
};

/** Rug layers sit just above the floor; polygon offset keeps them from flickering into it. */
const rugMats = new Map<string, MeshLambertMaterial>();
const rugPaint = (colour: string, layer: number) => {
  const key = `${colour}/${layer}`;
  let m = rugMats.get(key);
  if (!m) {
    m = new MeshLambertMaterial({
      color: colour,
      polygonOffset: true,
      polygonOffsetFactor: -1 - layer,
      polygonOffsetUnits: -2 - 2 * layer,
    });
    rugMats.set(key, m);
  }
  return m;
};

function at(geo: BufferGeometry, mat: Material, p: Vec, r: Vec = [0, 0, 0], s: Vec | number = 1): Part {
  const scale = typeof s === "number" ? new Vector3(s, s, s) : new Vector3(...s);
  const q = new Quaternion().setFromEuler(new Euler(...r));
  return { geo, mat, m: new Matrix4().compose(new Vector3(...p), q, scale) };
}

const UP = new Vector3(0, 1, 0);
/** A shape stretched from a to b (its height axis along a→b), `sx`/`sz` thick. */
function between(geo: BufferGeometry, mat: Material, a: Vec, b: Vec, sx: number, sz = sx): Part {
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const dir = vb.clone().sub(va);
  const length = dir.length();
  const q = new Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { geo, mat, m: new Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new Vector3(sx, length, sz)) };
}

/** Moves parts built in a sub-object's own space (a tilted board) into its parent's. */
function within(parent: Matrix4, parts: Part[]): Part[] {
  return parts.map((p) => ({ ...p, m: p.m.clone().premultiply(parent) }));
}

function bake(parts: Part[]): Group {
  const byMaterial = new Map<Material, BufferGeometry[]>();
  for (const { geo, mat, m } of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    const list = byMaterial.get(mat);
    if (list) list.push(g);
    else byMaterial.set(mat, [g]);
  }
  const group = new Group();
  for (const [mat, list] of byMaterial) {
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (merged) group.add(new Mesh(merged, mat));
  }
  return group;
}

function disposeGroup(group: Object3D) {
  group.traverse((o) => {
    if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose();
  });
}

/** Bakes once per mount. `inert` objects are pure decoration: taps pass through them. */
function useBaked(build: () => Part[], inert = false) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const group = useMemo(() => {
    const g = bake(build());
    if (inert) g.traverse((o) => ((o as Mesh).raycast = noRaycast));
    return g;
  }, []);
  useEffect(() => () => disposeGroup(group), [group]);
  return group;
}

/** Deterministic "random" in [0, 1), so the plants look the same on every visit. */
const rnd = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------------------------------------------------------------------------------------------
// walls: pastel trim, scalloped border and bunting

type Wall = { along: "x" | "z"; fixed: number; from: number; to: number; rotY: number };
const OFF = 0.04;
const WALLS: Record<"back" | "front" | "right" | "left", Wall> = {
  back: { along: "x", fixed: ROOM.minZ + OFF, from: ROOM.minX, to: ROOM.maxX, rotY: 0 },
  front: { along: "x", fixed: ROOM.maxZ - OFF, from: ROOM.minX, to: ROOM.maxX, rotY: Math.PI },
  right: { along: "z", fixed: ROOM.maxX - OFF, from: ROOM.minZ, to: ROOM.maxZ, rotY: -Math.PI / 2 },
  left: { along: "z", fixed: ROOM.minX + OFF, from: ROOM.minZ, to: ROOM.maxZ, rotY: Math.PI / 2 },
};

/** A point on a wall, `out` metres into the room, at height y and `t` metres along it. */
function onWall(w: Wall, t: number, y: number, out = 0): Vec {
  const inward = w.along === "x" ? (w.rotY === 0 ? 1 : -1) : w.rotY > 0 ? 1 : -1;
  return w.along === "x" ? [t, y, w.fixed + inward * out] : [w.fixed + inward * out, y, t];
}

function strip(w: Wall, from: number, to: number, y: number, height: number, depth: number, mat: Material): Part {
  const mid = (from + to) / 2;
  const length = to - from;
  const size: Vec = w.along === "x" ? [length, height, depth] : [depth, height, length];
  return at(GEO.box, mat, onWall(w, mid, y, depth / 2 - OFF), [0, 0, 0], size);
}

function wallTrimParts(): Part[] {
  const parts: Part[] = [];
  const crown = paint(PASTEL.mint);
  const rail = paint(PASTEL.pink);
  const scallops = [paint(PASTEL.pink), paint(PASTEL.butter)];
  for (const w of Object.values(WALLS)) {
    parts.push(strip(w, w.from, w.to, ROOM.height - 0.05, 0.1, 0.06, crown));
    // a chair rail on top of the wood panelling (the left wall has windows past z = 1)
    parts.push(strip(w, w.from, w === WALLS.left ? 1 : w.to, 0.925, 0.05, 0.07, rail));
    // little scallops hanging under the crown moulding, two colours in turn
    const step = 0.15;
    const count = Math.floor((w.to - w.from) / step);
    for (let i = 0; i < count; i++) {
      const t = w.from + step / 2 + i * step;
      parts.push(at(GEO.scallop, scallops[i % 2], onWall(w, t, ROOM.height - 0.1, 0.025), [0, w.rotY, 0], 0.07));
    }
  }
  return parts;
}

/** Strings of pastel flags hanging in shallow swags. */
function buntingParts(): Part[] {
  const swags: { w: Wall; from: number; to: number }[] = [
    { w: WALLS.right, from: -4.6, to: -0.3 },
    { w: WALLS.right, from: -0.3, to: 4.0 },
    { w: WALLS.front, from: -5.6, to: -0.6 },
    { w: WALLS.front, from: -0.6, to: 5.0 },
  ];
  const cord = paint("#E9D8C4");
  const parts: Part[] = [];
  let colour = 0;
  for (const { w, from, to } of swags) {
    const top = 2.98;
    const sag = 0.22;
    const point = (t: number) => {
      const [x, y, z] = onWall(w, from + (to - from) * t, top - sag * Math.sin(Math.PI * t), 0.03);
      return new Vector3(x, y, z);
    };
    const curve = new CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => point(i / 8)));
    parts.push({ geo: new TubeGeometry(curve, 28, 0.006, 4), mat: cord, m: new Matrix4() });
    const flags = Math.floor(Math.abs(to - from) / 0.3);
    for (let i = 0; i < flags; i++) {
      const p = point((i + 0.5) / flags);
      parts.push(at(GEO.flag, MAT.flags[colour++ % MAT.flags.length], [p.x, p.y - 0.085, p.z], [0, w.rotY, -Math.PI / 2], [0.11, 0.11, 1]));
    }
  }
  return parts;
}

// ---------------------------------------------------------------------------------------------
// warm pendant lamps

const SHADE_BOTTOM = 2.3;
const SHADE_HEIGHT = 0.2;
const SHADE_COLOURS = [PASTEL.pink, PASTEL.mint, PASTEL.butter, PASTEL.lavender, PASTEL.peach, PASTEL.sky];

function pendantParts(colour: string): Part[] {
  const brass = paint("#E3C27A");
  const top = SHADE_BOTTOM + SHADE_HEIGHT;
  return [
    at(GEO.cyl, brass, [0, ROOM.height - 0.015, 0], [0, 0, 0], [0.06, 0.03, 0.06]),
    at(GEO.rod, brass, [0, (ROOM.height + top) / 2, 0], [0, 0, 0], [0.006, ROOM.height - top, 0.006]),
    at(GEO.cyl, brass, [0, top + 0.015, 0], [0, 0, 0], [0.035, 0.05, 0.035]),
    at(GEO.dome, paint(colour), [0, SHADE_BOTTOM, 0], [0, 0, 0], [0.22, SHADE_HEIGHT, 0.22]),
    at(GEO.dome, MAT.shadeInside, [0, SHADE_BOTTOM + 0.004, 0], [0, 0, 0], [0.212, SHADE_HEIGHT - 0.01, 0.212]),
    at(GEO.rim, brass, [0, SHADE_BOTTOM, 0], [Math.PI / 2, 0, 0], 0.22),
    at(GEO.ball, flat("#FFF4C9"), [0, SHADE_BOTTOM + 0.02, 0], [0, 0, 0], 0.055),
  ];
}

function Pendant({ x, z, colour }: { x: number; z: number; colour: string }) {
  const body = useBaked(() => pendantParts(colour));
  return (
    <Word word="lamp" position={[x, 0, z]}>
      <primitive object={body} />
      <sprite material={MAT.halo} position={[0, SHADE_BOTTOM + 0.02, 0]} scale={[0.95, 0.95, 1]} raycast={noRaycast} />
    </Word>
  );
}

const TABLE_TOP = 0.738;

/** The pendants over each table and the reading nook, and the warm pools they cast. */
export function PendantLamps() {
  const pools = useBaked(
    () => TABLES.map((t) => at(GEO.disc, MAT.pool, [t.x, TABLE_TOP, t.z], [-Math.PI / 2, 0, 0], 0.55)),
    true,
  );
  return (
    <>
      {TABLES.map((t, i) => (
        <Pendant key={i} x={t.x} z={t.z} colour={SHADE_COLOURS[i % SHADE_COLOURS.length]} />
      ))}
      <Pendant x={4.9} z={-2.7} colour={SHADE_COLOURS[5]} />
      <primitive object={pools} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// cake display case

type CakeKind = { sponge: string; filling: string; top: string; dollop: string; topper: string };
const CAKES: CakeKind[] = [
  { sponge: "#FFF1D6", filling: "#FF9EB5", top: "#FFC2D1", dollop: "#FFFFFF", topper: "#E8505B" }, // strawberry
  { sponge: "#D3EBC0", filling: "#FFFFFF", top: "#A9D58E", dollop: "#FFFFFF", topper: "#FF9EB5" }, // matcha
  { sponge: "#8A5A3C", filling: "#FFD9E2", top: "#5E3A24", dollop: "#FFD9E2", topper: "#E8505B" }, // chocolate
];

function cakeOnStand(k: CakeKind, x: number, y: number, z: number): Part[] {
  const china = paint("#FFFFFF");
  const y0 = y + 0.062;
  const parts = [
    at(GEO.cyl, china, [x, y + 0.004, z], [0, 0, 0], [0.05, 0.008, 0.05]),
    at(GEO.cyl, china, [x, y + 0.03, z], [0, 0, 0], [0.016, 0.05, 0.016]),
    at(GEO.cyl, china, [x, y + 0.056, z], [0, 0, 0], [0.11, 0.012, 0.11]),
    at(GEO.cyl, paint(k.sponge), [x, y0 + 0.045, z], [0, 0, 0], [0.085, 0.09, 0.085]),
    at(GEO.cyl, paint(k.filling), [x, y0 + 0.045, z], [0, 0, 0], [0.087, 0.014, 0.087]),
    at(GEO.cyl, paint(k.top), [x, y0 + 0.096, z], [0, 0, 0], [0.089, 0.018, 0.089]),
    at(GEO.bead, paint(k.topper), [x, y0 + 0.124, z], [0, 0, 0], 0.022),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(at(GEO.bead, paint(k.dollop), [x + Math.cos(a) * 0.062, y0 + 0.112, z + Math.sin(a) * 0.062], [0, 0, 0], 0.018));
  }
  return parts;
}

function cupcake(x: number, y: number, z: number, wrapper: string, frosting: string): Part[] {
  return [
    at(GEO.taper, paint(wrapper), [x, y + 0.025, z], [0, 0, 0], [0.035, 0.05, 0.035]),
    at(GEO.bead, paint(frosting), [x, y + 0.058, z], [0, 0, 0], [0.038, 0.02, 0.038]),
    at(GEO.cone, paint(frosting), [x, y + 0.085, z], [0, 0, 0], [0.032, 0.055, 0.032]),
    at(GEO.bead, paint("#E8505B"), [x, y + 0.115, z], [0, 0, 0], 0.011),
  ];
}

function macaron(x: number, y: number, z: number, colour: string): Part[] {
  return [
    at(GEO.bead, paint(colour), [x, y + 0.02, z], [0, 0, 0], [0.028, 0.017, 0.028]),
    at(GEO.cyl, paint(PASTEL.cream), [x, y + 0.02, z], [0, 0, 0], [0.0285, 0.006, 0.0285]),
  ];
}

function cakeCaseParts(): Part[] {
  const W = 0.9;
  const D = 0.46;
  const H = 0.5;
  const frame = paint("#F4B6C2");
  const post = paint(PASTEL.cream);
  const parts: Part[] = [
    at(GEO.box, frame, [0, 0.03, 0], [0, 0, 0], [W + 0.02, 0.06, D + 0.02]),
    at(GEO.box, frame, [0, H, 0], [0, 0, 0], [W + 0.02, 0.035, D + 0.02]),
    at(GEO.bead, paint(PASTEL.butter), [0, H + 0.03, 0], [0, 0, 0], 0.03),
    at(GEO.box, MAT.glass, [0, (H + 0.06) / 2, 0], [0, 0, 0], [W, H - 0.075, D]),
    at(GEO.box, MAT.glass, [0, 0.27, 0], [0, 0, 0], [W - 0.02, 0.01, D - 0.02]),
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(at(GEO.box, post, [(sx * W) / 2, H / 2, (sz * D) / 2], [0, 0, 0], [0.025, H, 0.025]));
    }
  }
  [-0.27, 0, 0.27].forEach((x, i) => parts.push(...cakeOnStand(CAKES[i], x, 0.275, 0)));
  const wrappers = [PASTEL.mint, PASTEL.lavender, PASTEL.peach, PASTEL.sky];
  const frostings = ["#FFC2D1", PASTEL.cream, "#BDE8D2", PASTEL.butter];
  [-0.3, -0.1, 0.1, 0.3].forEach((x, i) => parts.push(...cupcake(x, 0.06, 0.1, wrappers[i], frostings[i])));
  const shells = ["#FFB3C6", "#BDE8D2", "#D9CCF2", PASTEL.butter, PASTEL.peach];
  shells.forEach((c, i) => parts.push(...macaron(-0.32 + i * 0.16, 0.06, -0.11, c)));
  return parts;
}

/** A pastel glass case of cakes, cupcakes and macarons on the counter. */
export function CakeCase({ position }: { position: Vec }) {
  const body = useBaked(cakeCaseParts);
  return (
    <Word word="cake" position={position}>
      <primitive object={body} />
    </Word>
  );
}

// ---------------------------------------------------------------------------------------------
// chalkboards

const CHALK = { white: "#F7F3E8", pink: "#FFB3C6", yellow: "#F9DF8C", mint: "#A8E6CF" };

/** A heart from a turned square and two discs, flat in the XY plane. */
function heart(cx: number, cy: number, size: number, z: number, mat: Material): Part[] {
  const k = size / (2 * Math.SQRT2);
  return [
    at(GEO.plane, mat, [cx, cy, z], [0, 0, Math.PI / 4], [size, size, 1]),
    at(GEO.disc, mat, [cx - k, cy + k, z], [0, 0, 0], size / 2),
    at(GEO.disc, mat, [cx + k, cy + k, z], [0, 0, 0], size / 2),
  ];
}

function bar(x: number, y: number, w: number, h: number, z: number, mat: Material, angle = 0): Part {
  return at(GEO.plane, mat, [x, y, z], [0, 0, angle], [w, h, 1]);
}

/** A wavy chalk line from x0 to x1 around height y. */
function squiggle(x0: number, x1: number, y: number, z: number, mat: Material, waves = 4, amp = 0.025): Part[] {
  const parts: Part[] = [];
  const steps = waves * 4;
  let prev: Vec = [x0, y, z];
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const next: Vec = [x, y + Math.sin((i / steps) * waves * Math.PI * 2) * amp, z];
    const mid: Vec = [(prev[0] + next[0]) / 2, (prev[1] + next[1]) / 2, z];
    const length = Math.hypot(next[0] - prev[0], next[1] - prev[1]);
    parts.push(bar(mid[0], mid[1], length + 0.008, 0.014, z, mat, Math.atan2(next[1] - prev[1], next[0] - prev[0])));
    prev = next;
  }
  return parts;
}

function chalkMenuParts(): Part[] {
  const white = flat(CHALK.white);
  const pink = flat(CHALK.pink);
  const yellow = flat(CHALK.yellow);
  const mint = flat(CHALK.mint);
  const z = 0.037;
  const parts: Part[] = [
    at(GEO.box, paint("#E9A6B8"), [0, 0, 0], [0, 0, 0], [2.4, 1.2, 0.06]),
    at(GEO.box, paint("#36453E"), [0, 0, 0.032], [0, 0, 0], [2.2, 1.0, 0.004]),
    // the title and its pink underline
    bar(-0.25, 0.38, 0.8, 0.075, z, white),
    ...squiggle(-0.7, 0.2, 0.29, z, pink, 5, 0.018),
  ];
  // four drinks with heart bullets and yellow prices
  [0.15, -0.02, -0.19, -0.36].forEach((y, i) => {
    parts.push(...heart(-0.92, y, 0.05, z, i % 2 ? mint : pink));
    parts.push(bar(-0.42 + (i % 2) * 0.05, y, 0.85 - i * 0.08, 0.05, z, white));
    parts.push(bar(0.33, y, 0.22, 0.05, z, yellow));
  });
  // a doodled coffee cup with steam, a heart and some stars
  const cx = 0.78;
  const cy = -0.12;
  parts.push(bar(cx, cy - 0.13, 0.17, 0.018, z, white));
  parts.push(bar(cx - 0.1, cy - 0.03, 0.2, 0.018, z, white, Math.PI / 2 - 0.25));
  parts.push(bar(cx + 0.1, cy - 0.03, 0.2, 0.018, z, white, Math.PI / 2 + 0.25));
  parts.push(bar(cx, cy + 0.07, 0.25, 0.018, z, white));
  parts.push(bar(cx, cy - 0.17, 0.34, 0.018, z, white));
  parts.push(at(GEO.arc, white, [cx + 0.13, cy - 0.01, z], [0, 0, -Math.PI / 2], [0.045, 0.045, 0.2]));
  for (const dx of [-0.06, 0, 0.06]) {
    for (let i = 0; i < 3; i++) {
      const y = cy + 0.11 + i * 0.045;
      parts.push(bar(cx + dx + (i % 2 ? 0.012 : -0.012), y, 0.012, 0.05, z, white, i % 2 ? 0.4 : -0.4));
    }
  }
  parts.push(...heart(cx, cy - 0.04, 0.06, z + 0.001, pink));
  for (const [sx, sy] of [
    [0.55, 0.36],
    [0.98, 0.3],
    [0.45, 0.22],
  ]) {
    parts.push(at(GEO.plane, yellow, [sx, sy, z], [0, 0, Math.PI / 4], [0.04, 0.04, 1]));
    parts.push(at(GEO.plane, yellow, [sx, sy, z], [0, 0, 0], [0.04, 0.04, 1]));
  }
  // a dotted border along the bottom
  const dots = [pink, mint, yellow];
  for (let i = 0; i <= 20; i++) parts.push(at(GEO.disc, dots[i % 3], [-1.0 + i * 0.1, -0.44, z], [0, 0, 0], 0.016));
  return parts;
}

/** The menu board on the back wall: chalk drinks, prices and doodles in a pastel frame. */
export function ChalkMenu({ position }: { position: Vec }) {
  const body = useBaked(chalkMenuParts);
  return (
    <Word word="menu" position={position}>
      <primitive object={body} />
    </Word>
  );
}

function counterSignParts(): Part[] {
  const frame = paint(PASTEL.mint);
  const tilt = 0.28;
  const front = new Matrix4().compose(
    new Vector3(0, 0.16, 0.045),
    new Quaternion().setFromEuler(new Euler(-tilt, 0, 0)),
    new Vector3(1, 1, 1),
  );
  const back = new Matrix4().compose(
    new Vector3(0, 0.16, -0.045),
    new Quaternion().setFromEuler(new Euler(tilt, 0, 0)),
    new Vector3(1, 1, 1),
  );
  const z = 0.0115;
  return [
    ...within(front, [
      at(GEO.box, frame, [0, 0, 0], [0, 0, 0], [0.26, 0.34, 0.016]),
      at(GEO.box, paint("#36453E"), [0, 0, 0.009], [0, 0, 0], [0.22, 0.29, 0.004]),
      ...heart(0, 0.075, 0.06, z, flat(CHALK.pink)),
      bar(0, -0.01, 0.15, 0.014, z, flat(CHALK.white)),
      bar(0, -0.05, 0.11, 0.014, z, flat(CHALK.white)),
      bar(0, -0.09, 0.13, 0.014, z, flat(CHALK.yellow)),
    ]),
    ...within(back, [at(GEO.box, frame, [0, 0, 0], [0, 0, 0], [0.26, 0.34, 0.016])]),
    at(GEO.rod, paint("#E3C27A"), [0, 0.325, 0], [0, 0, Math.PI / 2], [0.01, 0.27, 0.01]),
  ];
}

/** A little A-frame "today's special" board standing on the counter. */
export function CounterSign({ position, rotation = 0 }: { position: Vec; rotation?: number }) {
  const body = useBaked(counterSignParts);
  return (
    <Word word="menu" position={position} rotation={[0, rotation, 0]}>
      <primitive object={body} />
    </Word>
  );
}

// ---------------------------------------------------------------------------------------------
// rugs

type Rug = { x: number; z: number; r: number; sx: number; sz: number; base: string; ring: string; centre: string };
const RUGS: Rug[] = [
  { x: 4.6, z: 1.0, r: 1.0, sx: 0.9, sz: 1.25, base: "#DCCFF4", ring: "#FFFFFF", centre: "#F9D0DC" },
  { x: 4.9, z: -2.7, r: 1.0, sx: 0.8, sz: 1.35, base: "#CDEBDF", ring: "#FFFFFF", centre: "#F9E7A8" },
  { x: 0.4, z: 4.1, r: 0.85, sx: 1.25, sz: 0.95, base: "#F9CFDA", ring: "#FFFFFF", centre: "#FFF1C9" },
];

function rugParts(): Part[] {
  const flatDown: Vec = [-Math.PI / 2, 0, 0];
  const parts: Part[] = [];
  for (const { x, z, r, sx, sz, base, ring, centre } of RUGS) {
    parts.push(at(GEO.disc, rugPaint(base, 0), [x, 0.006, z], flatDown, [r * sx, r * sz, 1]));
    // a scalloped edge: discs all round the rim
    const bumps = 30;
    for (let i = 0; i < bumps; i++) {
      const a = (i / bumps) * Math.PI * 2;
      parts.push(at(GEO.disc, rugPaint(base, 0), [x + Math.cos(a) * r * sx, 0.006, z + Math.sin(a) * r * sz], flatDown, r * 0.1));
    }
    parts.push(at(GEO.ring, rugPaint(ring, 1), [x, 0.009, z], flatDown, [r * sx, r * sz, 1]));
    parts.push(at(GEO.disc, rugPaint(centre, 1), [x, 0.009, z], flatDown, [r * sx * 0.45, r * sz * 0.45, 1]));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      parts.push(at(GEO.disc, rugPaint(ring, 1), [x + Math.cos(a) * r * sx * 0.58, 0.009, z + Math.sin(a) * r * sz * 0.58], flatDown, r * 0.035));
    }
  }
  return parts;
}

// ---------------------------------------------------------------------------------------------
// plants

type PlantKind = "bush" | "snake" | "cactus";

function potParts(colour: string, s: number): Part[] {
  return [
    at(GEO.taper, paint(colour), [0, 0.2 * s, 0], [0, 0, 0], [0.2 * s, 0.4 * s, 0.2 * s]),
    at(GEO.cyl, paint(PASTEL.cream), [0, 0.4 * s, 0], [0, 0, 0], [0.215 * s, 0.05 * s, 0.215 * s]),
    at(GEO.disc, paint("#6B4A35"), [0, 0.426 * s, 0], [-Math.PI / 2, 0, 0], 0.19 * s),
  ];
}

function plantParts(kind: PlantKind, pot: string, s: number, seed: number): Part[] {
  const parts = potParts(pot, s);
  const soil = 0.42 * s;
  if (kind === "bush") {
    parts.push(at(GEO.blob, paint(GREENS[0]), [0, soil + 0.3 * s, 0], [0, 0, 0], 0.26 * s));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd(seed + i);
      const rad = 0.18 * s;
      parts.push(at(GEO.blob, paint(GREENS[(i % 2) + 1]), [Math.cos(a) * rad, soil + (0.16 + rnd(seed + i + 9) * 0.12) * s, Math.sin(a) * rad], [a, a, 0], (0.15 + rnd(seed + i + 3) * 0.05) * s));
    }
    parts.push(at(GEO.blob, paint(GREENS[1]), [0.04 * s, soil + 0.52 * s, 0], [0, 0, 0], 0.15 * s));
  } else if (kind === "snake") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rnd(seed + i) * 0.5;
      const lean = 0.08 + rnd(seed + i + 5) * 0.12;
      const h = (0.5 + rnd(seed + i + 7) * 0.3) * s;
      const base: Vec = [Math.cos(a) * 0.06 * s, soil, Math.sin(a) * 0.06 * s];
      const tip: Vec = [base[0] + Math.cos(a) * h * lean, soil + h, base[2] + Math.sin(a) * h * lean];
      parts.push(between(GEO.blade, paint(i % 2 ? "#3F8F5A" : GREENS[0]), base, tip, 0.05 * s, 0.018 * s));
    }
  } else {
    const green = paint("#7CC68A");
    parts.push(at(GEO.ball, green, [0, soil + 0.2 * s, 0], [0, 0, 0], [0.11 * s, 0.22 * s, 0.11 * s]));
    parts.push(at(GEO.ball, green, [0.12 * s, soil + 0.24 * s, 0], [0, 0, -0.3], [0.045 * s, 0.09 * s, 0.045 * s]));
    parts.push(at(GEO.ball, green, [-0.12 * s, soil + 0.18 * s, 0], [0, 0, 0.3], [0.045 * s, 0.08 * s, 0.045 * s]));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(at(GEO.bead, paint("#FF9EB5"), [Math.cos(a) * 0.035 * s, soil + 0.43 * s, Math.sin(a) * 0.035 * s], [0, 0, 0], 0.03 * s));
    }
    parts.push(at(GEO.bead, paint(PASTEL.butter), [0, soil + 0.445 * s, 0], [0, 0, 0], 0.022 * s));
  }
  return parts;
}

function FloorPlant({ kind, pot, x, z, size = 1, seed = 1 }: { kind: PlantKind; pot: string; x: number; z: number; size?: number; seed?: number }) {
  const body = useBaked(() => plantParts(kind, pot, size, seed));
  return (
    <Word word="plant" position={[x, 0, z]}>
      <primitive object={body} />
    </Word>
  );
}

const POT_Y = 2.42;

function hangingParts(pot: string, seed: number): Part[] {
  const cord = paint(PASTEL.cream);
  const potR = 0.13;
  const parts: Part[] = [
    at(GEO.bowl, paint(pot), [0, POT_Y, 0], [0, 0, 0], [potR, 0.13, potR]),
    at(GEO.rim, paint(PASTEL.cream), [0, POT_Y, 0], [Math.PI / 2, 0, 0], potR),
    at(GEO.cyl, cord, [0, ROOM.height - 0.01, 0], [0, 0, 0], [0.03, 0.02, 0.03]),
    at(GEO.blob, paint(GREENS[0]), [0, POT_Y + 0.03, 0], [0, 0, 0], [0.13, 0.08, 0.13]),
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.push(between(GEO.rod, cord, [0, ROOM.height - 0.01, 0], [Math.cos(a) * potR, POT_Y, Math.sin(a) * potR], 0.004));
  }
  // trailing vines with round leaves
  for (let v = 0; v < 6; v++) {
    const a = (v / 6) * Math.PI * 2 + 0.3;
    const length = 0.3 + rnd(seed + v) * 0.35;
    let prev: Vec = [Math.cos(a) * 0.12, POT_Y, Math.sin(a) * 0.12];
    for (let j = 1; j <= 4; j++) {
      const out = 0.14 + j * 0.015;
      const wiggle = Math.sin(j * 1.7 + v) * 0.03;
      const next: Vec = [Math.cos(a + wiggle) * out, POT_Y - (j * length) / 4, Math.sin(a + wiggle) * out];
      parts.push(between(GEO.rod, paint(GREENS[2]), prev, next, 0.004));
      parts.push(at(GEO.blob, paint(GREENS[(v + j) % 3]), next, [j, v, 0], [0.04, 0.026, 0.04]));
      prev = next;
    }
  }
  return parts;
}

function HangingPlant({ x, z, pot, seed }: { x: number; z: number; pot: string; seed: number }) {
  const body = useBaked(() => hangingParts(pot, seed));
  return (
    <Word word="plant" position={[x, 0, z]}>
      <primitive object={body} />
    </Word>
  );
}

// ---------------------------------------------------------------------------------------------
// the sleeping cat on the window seat

/** Where the window seat stands (under the second window); layout.ts keeps the player out. */
export const CAT_SEAT = { x: ROOM.minX + 0.235, z: 3.63 };
const SEAT_TOP = 0.49;

function seatParts(): Part[] {
  return [
    at(GEO.box, paint("#F3E3D3"), [0, 0.21, 0], [0, 0, 0], [0.45, 0.42, 0.85]),
    at(GEO.box, paint("#F7C6D0"), [0.226, 0.21, 0], [0, 0, 0], [0.005, 0.28, 0.7]),
    at(GEO.box, paint("#D9CCF2"), [0, 0.455, 0], [0, 0, 0], [0.44, 0.07, 0.84]),
    ...heart(0, 0.21, 0.07, 0, paint(PASTEL.cream)).map((p) => ({
      ...p,
      m: p.m.clone().premultiply(new Matrix4().makeRotationY(Math.PI / 2)).premultiply(new Matrix4().makeTranslation(0.232, 0, 0)),
    })),
    // a tiny cactus at the far end of the seat
    ...within(new Matrix4().makeTranslation(0.02, SEAT_TOP, -0.33), plantParts("cactus", PASTEL.sky, 0.32, 4)),
  ];
}

function catParts(): Part[] {
  const fur = paint("#F6C28B");
  const stripe = paint("#E89E5C");
  const white = paint("#FFF8F0");
  const pink = paint("#F7A8B8");
  const dark = flat("#5A4636");
  const bodyR: Vec = [0.13, 0.095, 0.19];
  const parts: Part[] = [at(GEO.ball, fur, [0, 0.085, 0], [0, 0, 0], bodyR)];
  for (const sz of [-0.09, -0.02, 0.05]) {
    const f = Math.sqrt(1 - (sz / bodyR[2]) ** 2);
    parts.push(at(GEO.ball, stripe, [0, 0.087, sz], [0, 0, 0], [bodyR[0] * f + 0.003, bodyR[1] * f + 0.003, 0.018]));
  }
  // head resting on the front paws, turned to the room (+x)
  const hx = 0.05;
  const hy = 0.085;
  const hz = 0.2;
  parts.push(
    at(GEO.bead, white, [0.1, 0.022, 0.15], [0, 0, 0], [0.045, 0.025, 0.035]),
    at(GEO.bead, white, [0.1, 0.022, 0.25], [0, 0, 0], [0.045, 0.025, 0.035]),
    at(GEO.ball, fur, [hx, hy, hz], [0, 0, 0], [0.085, 0.075, 0.085]),
    at(GEO.bead, white, [hx + 0.065, hy - 0.025, hz], [0, 0, 0], [0.035, 0.03, 0.045]),
    at(GEO.bead, pink, [hx + 0.098, hy - 0.012, hz], [0, 0, 0], 0.011),
  );
  for (const side of [-1, 1]) {
    const ez = hz + side * 0.045;
    parts.push(at(GEO.cone, fur, [hx - 0.01, hy + 0.07, ez], [side * 0.35, 0, 0], [0.032, 0.06, 0.032]));
    parts.push(at(GEO.cone, pink, [hx + 0.004, hy + 0.066, ez], [side * 0.35, 0, 0], [0.018, 0.04, 0.012]));
    // closed, smiling eyes (a "‿" each) and pink cheeks
    parts.push(at(GEO.arc, dark, [hx + 0.079, hy + 0.012, hz + side * 0.032], [0, Math.PI / 2, Math.PI], [0.016, 0.016, 0.3]));
    parts.push(at(GEO.bead, pink, [hx + 0.072, hy - 0.012, hz + side * 0.052], [0, 0, 0], [0.006, 0.012, 0.016]));
  }
  // a tail curled round the back and along the room side
  const tail = new CatmullRomCurve3(
    (
      [
        [0, 0.04, -0.17],
        [0.09, 0.03, -0.17],
        [0.16, 0.03, -0.08],
        [0.17, 0.03, 0.03],
        [0.15, 0.035, 0.1],
      ] as Vec[]
    ).map((p) => new Vector3(...p)),
  );
  parts.push({ geo: new TubeGeometry(tail, 16, 0.026, 6), mat: fur, m: new Matrix4() });
  parts.push(at(GEO.bead, white, [0.15, 0.035, 0.1], [0, 0, 0], 0.027));
  return parts;
}

function zParts(): Part[] {
  const lilac = flat("#B9A7E8");
  const diag = Math.atan2(0.06, 0.05);
  return [
    at(GEO.box, lilac, [0, 0.03, 0], [0, 0, 0], [0.004, 0.01, 0.05]),
    at(GEO.box, lilac, [0, -0.03, 0], [0, 0, 0], [0.004, 0.01, 0.05]),
    at(GEO.box, lilac, [0, 0, 0], [diag, 0, 0], [0.004, 0.01, 0.078]),
  ];
}

function SleepingCat({ animate }: { animate: boolean }) {
  const seat = useBaked(seatParts);
  const cat = useBaked(catParts);
  const z = useBaked(zParts, true);
  const zs = useMemo(() => [z, z.clone(), z.clone()], [z]);
  const catRef = useRef<Group>(null);
  const zRefs = useRef<(Group | null)[]>([]);
  const time = useRef(0);

  // the Zzz rise from the cat's head; with reduced motion two stay still beside it
  const placeZ = (g: Group | null, i: number, phase: number) => {
    if (!g) return;
    const s = Math.sin(Math.PI * phase) * (0.8 + phase * 0.7);
    g.position.set(0.1, 0.2 + phase * 0.35, 0.2 - phase * 0.08 + Math.sin(phase * 6 + i) * 0.02);
    g.scale.setScalar(Math.max(s, 0.001));
  };
  useLayoutEffect(() => {
    zRefs.current.forEach((g, i) => placeZ(g, i, [0.3, 0.6, 0][i]));
    if (catRef.current) catRef.current.scale.set(1, 1, 1);
  }, [animate]);

  useFrame((_, delta) => {
    if (!animate) return;
    time.current += Math.min(delta, 0.1);
    const t = time.current;
    if (catRef.current) {
      const breath = Math.sin(t * 1.8);
      catRef.current.scale.set(1, 1 + breath * 0.04, 1 + breath * 0.01);
    }
    zRefs.current.forEach((g, i) => placeZ(g, i, (t * 0.3 + i / 3) % 1));
  });

  return (
    <group position={[CAT_SEAT.x, 0, CAT_SEAT.z]}>
      <primitive object={seat} />
      <group position={[0, SEAT_TOP, 0.04]}>
        <group ref={catRef}>
          <Word word="cat" position={[0.03, 0, 0.03]}>
            <HitBox size={[0.36, 0.26, 0.6]} />
            <primitive object={cat} position={[-0.03, 0, -0.03]} />
          </Word>
        </group>
        {zs.map((g, i) => (
          <group key={i} ref={(el) => void (zRefs.current[i] = el)}>
            <primitive object={g} />
          </group>
        ))}
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------------------

/** Floor plants stand where layout.ts has a small collider for each. */
export const FLOOR_PLANTS = [
  { kind: "bush", pot: PASTEL.mint, x: ROOM.minX + 0.28, z: 1.05, size: 1.15, seed: 1 },
  { kind: "snake", pot: PASTEL.pink, x: -3.85, z: 4.72, size: 1, seed: 2 },
  { kind: "cactus", pot: PASTEL.butter, x: -2.33, z: 4.72, size: 0.9, seed: 3 },
  { kind: "bush", pot: PASTEL.peach, x: 0.32, z: -2.5, size: 0.7, seed: 4 },
] as const;

const HANGING = [
  { x: -5.5, z: 1.4, pot: PASTEL.pink, seed: 11 },
  { x: -5.45, z: 3.7, pot: PASTEL.lavender, seed: 12 },
  { x: 5.45, z: -2.7, pot: PASTEL.butter, seed: 13 },
  { x: 5.45, z: 3.2, pot: PASTEL.mint, seed: 14 },
];

/** Everything here that is not tied to one spot in the scene's own furniture code. */
export function CosyDecor({ animate }: { animate: boolean }) {
  const trim = useBaked(wallTrimParts, true);
  const bunting = useBaked(buntingParts, true);
  const rugs = useBaked(rugParts, true);
  return (
    <>
      <primitive object={trim} />
      <primitive object={bunting} />
      <primitive object={rugs} />
      <PendantLamps />
      {FLOOR_PLANTS.map((p) => (
        <FloorPlant key={p.seed} {...p} />
      ))}
      {HANGING.map((p) => (
        <HangingPlant key={p.seed} {...p} />
      ))}
      <SleepingCat animate={animate} />
    </>
  );
}
