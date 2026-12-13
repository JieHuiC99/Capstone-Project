import { useMemo, useRef, type MutableRefObject } from "react";
import { Platform } from "react-native";
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  MeshLambertMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Euler,
  Quaternion,
  Vector3,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { CafeLanguage, WorldObject } from "../cafe-state";
import type { CafeInput } from "../cafe/input";
import type { Point } from "../cafe/layout";
import { Character, LotlNpc } from "../cafe/npcs";
import { Prop } from "../cafe/props";
import { Fitted, Passersby, StandingShadows, Sun } from "./life";
import { useWorldPicking } from "../picking";
import { StatsProbe } from "../stats-probe";
import {
  ARCH_PILLARS,
  ARCH_X,
  CROSSING_X,
  DECOR,
  LAMPS,
  NOBORI,
  SHOP_WIDTH,
  SHOPS,
  STREET,
  STREET_NPCS,
  THINGS,
  type Shop,
  type StreetNpcId,
} from "./layout";
import { signText, type StreetWordKey } from "./words";

/**
 * Lotl Street, a Japanese shōtengai (shopping street), built in code from simple shapes with
 * flat colours (no textures or model files except the three Kenney characters the café already
 * ships). Writing on decorations (banners, the arch, 止まれ) appears only in the Japanese
 * course; shop signs carry the course's own word. Each shop front is baked into
 * one mesh with vertex colours, so the street draws in a few dozen calls. On web the signs
 * carry their word, painted on a canvas texture; on Android (no 2D canvas) a sign is a plain
 * board, and tapping it still shows the word.
 */

export type StreetPick = { word: StreetWordKey } | { npc: StreetNpcId } | { door: "cafe" };

type Props = {
  input: CafeInput;
  touch: boolean;
  onHover?: (pick: StreetPick | null) => void;
  staticScene: boolean;
  player: MutableRefObject<Point>;
  pickRef: MutableRefObject<((nx: number, ny: number) => StreetPick | null) | null>;
  onFirstFrame?: () => void;
  words: Record<StreetWordKey, WorldObject>;
  language: CafeLanguage;
};

const C = {
  sky: "#F4DFCC", // late afternoon
  pavement: "#E3DACB",
  road: "#8F939A",
  line: "#F4F4F0",
  tactile: "#F2C230",
  manhole: "#5E6168",
  kerb: "#C9BBA6",
  glass: "#CFE9F2",
  frame: "#6B6F78",
  door: "#5A3E36",
  dark: "#4A2F3B",
  tile: "#4F5965",
  tileEdge: "#3B434D",
  rail: "#7C808A",
  ac: "#ECEBE6",
  park: "#BFDDA5",
  trunk: "#8B6B4A",
  crown: "#6FAE6A",
  sakura: "#F4B6C8",
  sakuraLight: "#F9D2DD",
  red: "#D9473B",
  vermilion: "#D2452B",
  white: "#FFFFFF",
  teal: "#2EC4B6",
  apple: "#E0413A",
  stall: "#B98352",
  bike: "#3B6FB6",
  pole: "#B5B1A8",
  wire: "#2E2E33",
  lamp: "#5B5F73",
  bulb: "#FFF4C2",
  stone: "#B9B3A8",
  wood: "#C9A27A",
};

type Part = { geo: BufferGeometry; colour: string };

const tmp = { m: new Matrix4(), q: new Quaternion(), e: new Euler(), s: new Vector3(1, 1, 1), p: new Vector3() };
const UP = new Vector3(0, 1, 0);

/** A shape moved into place and given a flat colour, ready to be merged. */
function part(geo: BufferGeometry, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Part {
  tmp.q.setFromEuler(tmp.e.set(rx, ry, rz));
  geo.applyMatrix4(tmp.m.compose(tmp.p.set(x, y, z), tmp.q, tmp.s));
  return { geo, colour };
}

const box = (w: number, h: number, d: number, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  part(new BoxGeometry(w, h, d), colour, x, y, z, rx, ry, rz);

/** A thin rod from a to b (wires, ropes). */
function rod(a: Vector3, b: Vector3, radius: number, colour: string): Part {
  const dir = new Vector3().subVectors(b, a);
  const geo = new CylinderGeometry(radius, radius, dir.length(), 3, 1, true);
  tmp.q.setFromUnitVectors(UP, dir.normalize());
  geo.applyMatrix4(tmp.m.compose(tmp.p.addVectors(a, b).multiplyScalar(0.5), tmp.q, tmp.s));
  return { geo, colour };
}

/** Points along a sagging cable between a and b (a parabola is close enough to a catenary). */
function sag(a: Vector3, b: Vector3, drop: number, steps = 8): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return new Vector3().lerpVectors(a, b, t).setY(a.y + (b.y - a.y) * t - drop * 4 * t * (1 - t));
  });
}

function cable(a: Vector3, b: Vector3, drop: number, radius: number, colour: string): Part[] {
  const pts = sag(a, b, drop);
  return pts.slice(1).map((p, i) => rod(pts[i], p, radius, colour));
}

/** A paper lantern: a stretched sphere with dark rims. */
function lanternParts(x: number, y: number, z: number, r: number, colour: string): Part[] {
  const body = new SphereGeometry(r, 10, 8);
  body.scale(1, 1.35, 1);
  return [
    part(body, colour, x, y, z),
    part(new CylinderGeometry(r * 0.55, r * 0.55, r * 0.25, 8), C.wire, x, y + r * 1.35, z),
    part(new CylinderGeometry(r * 0.55, r * 0.55, r * 0.25, 8), C.wire, x, y - r * 1.35, z),
  ];
}

/** Merges flat-coloured parts into one geometry with per-vertex colours: one draw call. */
function bake(parts: Part[]): BufferGeometry {
  const ready = parts.map(({ geo, colour }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const c = new Color(colour);
    const n = g.getAttribute("position").count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colours.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new Float32BufferAttribute(colours, 3));
    g.deleteAttribute("uv");
    return g;
  });
  const merged = mergeGeometries(ready, false)!;
  for (const g of ready) g.dispose();
  return merged;
}

/** One shared material for every baked mesh (the glow makes its own copies). */
const BAKED = new MeshLambertMaterial({ vertexColors: true });

function Baked({ parts, inert = false }: { parts: () => Part[]; inert?: boolean }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(() => bake(parts()), []);
  return <mesh geometry={geometry} material={BAKED} castShadow receiveShadow raycast={inert ? () => undefined : undefined} />;
}

const FONT = `"Hiragino Sans", "Yu Gothic", "Microsoft YaHei", "Malgun Gothic", sans-serif`;

type Paint = { text: string; bg: string | null; fg: string; vertical?: boolean; w?: number; h?: number };

/**
 * Text painted on a canvas texture (web only: Android's GL has no 2D canvas to paint with).
 * `vertical` writes top to bottom, as on Japanese signboards; Latin text is turned on its side.
 */
function usePaint({ text, bg, fg, vertical = false, w = 512, h = 128 }: Paint) {
  return useMemo(() => {
    if (Platform.OS !== "web" || typeof document === "undefined" || !text) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const latin = /^[\x20-\x7e]+$/.test(text);
    if (vertical && !latin) {
      const chars = [...text];
      const size = Math.min(w * 0.72, (h * 0.9) / chars.length);
      ctx.font = `bold ${size}px ${FONT}`;
      const top = (h - size * chars.length) / 2 + size / 2;
      chars.forEach((ch, i) => ctx.fillText(ch, w / 2, top + i * size));
    } else {
      const along = vertical ? h : w;
      const across = vertical ? w : h;
      let size = across * 0.66;
      ctx.font = `bold ${size}px ${FONT}`;
      while (ctx.measureText(text).width > along * 0.92 && size > 12) ctx.font = `bold ${(size -= 2)}px ${FONT}`;
      if (vertical) {
        ctx.translate(w / 2, h / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillText(text, 0, size * 0.06);
      } else {
        ctx.fillText(text, w / 2, h * 0.53);
      }
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [text, bg, fg, vertical, w, h]);
}

type Placed = { width: number; height: number; position: [number, number, number]; rotation?: [number, number, number] };

function Painted({ paint, width, height, position, rotation }: Placed & { paint: Paint }) {
  const texture = usePaint(paint);
  if (!texture) return null;
  return (
    <mesh position={position} rotation={rotation} raycast={() => undefined}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} transparent={paint.bg === null} depthWrite={paint.bg !== null} />
    </mesh>
  );
}

function SignText({ text, colour, width, height, position }: { text: string; colour: string; width: number; height: number; position: [number, number, number] }) {
  return <Painted paint={{ text, bg: colour, fg: C.white }} width={width} height={height} position={position} />;
}

/**
 * One shop: a two-storey front facing the street (north side faces +z, south side is turned
 * round). Older shops have a grey tiled eave and roof edge, modern ones a balcony and a flat
 * top; each has a vertical signboard sticking out over the pavement, and some a noren.
 */
function ShopFront({ shop, text }: { shop: Shop; text: string }) {
  const w = SHOP_WIDTH - 0.12;
  const h = shop.height;
  const z = shop.side === "north" ? STREET.minZ : STREET.maxZ;
  const isCafe = shop.key === "cafe";
  const old = shop.roof === "tile";
  const parts = () => {
    const out: Part[] = [
      box(w, h, STREET.shopDepth, shop.wall, 0, h / 2, -STREET.shopDepth / 2),
      box(w, 0.35, 0.04, C.kerb, 0, 0.17, 0.02), // the base
      box(1.7, 1.5, 0.06, C.glass, -1.95, 1.45, 0.03),
      box(1.7, 1.5, 0.06, C.glass, 1.95, 1.45, 0.03),
      box(0.05, 1.5, 0.08, C.frame, -1.95, 1.45, 0.05), // window mullions
      box(0.05, 1.5, 0.08, C.frame, 1.95, 1.45, 0.05),
      box(1.9, 0.1, 0.12, shop.accent, -1.95, 0.68, 0.06), // window sills
      box(1.9, 0.1, 0.12, shop.accent, 1.95, 0.68, 0.06),
      box(3.7, 0.82, 0.1, shop.accent, 0, 3.45, 0.06), // the sign board
      box(w, 0.12, 0.16, C.kerb, 0, 3.95, 0.06), // the line between the two storeys
    ];
    // Upper floor: three windows with frames.
    for (const x of [-1.9, 0, 1.9]) {
      out.push(box(1.15, 1.0, 0.05, C.glass, x, 5.0, 0.03), box(1.3, 0.08, 0.1, C.frame, x, 4.46, 0.05));
      out.push(box(0.04, 1.0, 0.07, C.frame, x, 5.0, 0.05));
    }
    if (old) {
      // A tiled eave over the shop front (hisashi) and a tiled roof edge, rows of tiles as ridges.
      out.push(box(5.9, 0.1, 1.2, C.tile, 0, 2.78, 0.55, 0.32));
      for (let i = 0; i < 4; i++) out.push(box(5.95, 0.05, 0.05, C.tileEdge, 0, 2.95 - i * 0.12, 0.08 + i * 0.32));
      out.push(box(w + 0.5, 0.14, 1.3, C.tile, 0, h + 0.05, 0.4, 0.4));
      out.push(box(w + 0.55, 0.22, 0.24, C.tileEdge, 0, h - 0.2, 0.98));
      out.push(box(w + 0.3, 0.3, 0.3, C.tileEdge, 0, h + 0.45, -0.1)); // the ridge
    } else {
      out.push(box(5.6, 0.1, 1.15, shop.accent, 0, 2.72, 0.52, 0.28)); // a fabric awning, sloping out
      out.push(box(w + 0.1, 0.3, 0.3, shop.accent, 0, h - 0.1, 0.05)); // the roof edge
      // A balcony on the upper floor with railings and an air conditioner.
      out.push(box(w - 0.6, 0.1, 0.7, C.kerb, 0, 4.0, 0.35));
      out.push(box(w - 0.6, 0.06, 0.06, C.rail, 0, 4.85, 0.68));
      for (let x = -(w - 0.6) / 2; x <= (w - 0.6) / 2 + 0.01; x += 0.45) out.push(box(0.04, 0.8, 0.04, C.rail, x, 4.45, 0.68));
      out.push(box(0.8, 0.55, 0.3, C.ac, 1.9, 4.35, 0.25));
      out.push(part(new CylinderGeometry(0.18, 0.18, 0.03, 12), C.frame, 1.75, 4.35, 0.41, Math.PI / 2));
    }
    if (!isCafe) out.push(box(1.3, 2.3, 0.08, C.door, 0, 1.15, 0.04), box(0.04, 2.3, 0.1, C.frame, 0, 1.15, 0.06)); // sliding doors
    // The vertical signboard (tate-kanban), sticking out from the upper floor.
    out.push(box(0.14, 2.3, 0.72, shop.accent, w / 2 - 0.3, 5.1, 0.48), box(0.06, 0.06, 0.5, C.rail, w / 2 - 0.3, 6.3, 0.3));
    return out;
  };
  const noren = () => {
    const out: Part[] = [part(new CylinderGeometry(0.03, 0.03, 1.6, 6), C.wood, 0, 2.38, 0.16, 0, 0, Math.PI / 2)];
    for (const x of [-0.5, -0.17, 0.17, 0.5]) out.push(box(0.31, 0.75, 0.02, shop.noren!, x, 1.98, 0.16));
    out.push(part(new CylinderGeometry(0.12, 0.12, 0.025, 14), C.white, 0, 2.05, 0.18, Math.PI / 2));
    return out;
  };
  const signX = w / 2 - 0.3;
  const vertical = { text, bg: shop.accent, fg: C.white, vertical: true, w: 128, h: 512 };
  return (
    <group position={[shop.x, 0, z]} rotation={[0, shop.side === "north" ? 0 : Math.PI, 0]} userData={{ word: shop.key }}>
      <Baked parts={parts} />
      {shop.noren ? <Baked parts={noren} inert /> : null}
      <SignText text={text} colour={shop.accent} width={3.4} height={0.68} position={[0, 3.45, 0.12]} />
      {/* The vertical signboard reads from both ways along the street. */}
      <Painted paint={vertical} width={0.62} height={2.2} position={[signX + 0.075, 5.1, 0.48]} rotation={[0, Math.PI / 2, 0]} />
      <Painted paint={vertical} width={0.62} height={2.2} position={[signX - 0.075, 5.1, 0.48]} rotation={[0, -Math.PI / 2, 0]} />
      {isCafe ? (
        // The café door: tapping it (or walking up to it) goes inside.
        <mesh position={[0, 1.15, 0.05]} userData={{ door: "cafe" }}>
          <boxGeometry args={[1.3, 2.3, 0.1]} />
          <meshLambertMaterial color="#8C5A3A" />
        </mesh>
      ) : null}
    </group>
  );
}

/** The station closes the west end of the street. */
function Station({ text }: { text: string }) {
  const parts = () => [
    box(16, 6.5, 6, "#F2EEE8", 0, 3.25, -3),
    box(16.4, 0.5, 6.6, "#8C4A5A", 0, 6.6, -3),
    box(4.6, 2.9, 0.08, C.dark, 0, 1.45, 0.04), // the entrance
    box(4.4, 0.9, 0.12, "#8C4A5A", 0, 3.6, 0.06), // the sign board
    box(1.8, 1.6, 0.06, C.glass, -4.5, 2.2, 0.03),
    box(1.8, 1.6, 0.06, C.glass, 4.5, 2.2, 0.03),
    box(1.4, 1.4, 0.1, C.white, 5.6, 4.6, 0.06), // the station clock
    part(new CylinderGeometry(0.5, 0.5, 0.06, 20), C.dark, 5.6, 4.6, 0.12, Math.PI / 2),
    part(new CylinderGeometry(0.45, 0.45, 0.07, 20), C.white, 5.6, 4.6, 0.13, Math.PI / 2),
    box(0.04, 0.32, 0.02, C.dark, 5.6, 4.72, 0.17),
    box(0.24, 0.04, 0.02, C.dark, 5.68, 4.6, 0.17),
  ];
  return (
    <group position={[STREET.minX, 0, 0]} rotation={[0, Math.PI / 2, 0]} userData={{ word: "station" }}>
      <Baked parts={parts} />
      <SignText text={text} colour="#8C4A5A" width={4.1} height={0.78} position={[0, 3.6, 0.13]} />
    </group>
  );
}

/** The shopping-street (shōtengai) arch over the west end, with the street's name. */
function Arch({ name }: { name: string }) {
  const span = STREET.maxZ - STREET.minZ - 0.4;
  const parts = () => [
    ...ARCH_PILLARS.map((p) => part(new CylinderGeometry(0.16, 0.2, 5.6, 10), C.rail, p.x, 2.8, p.z)),
    box(0.5, 1.1, span + 0.6, "#8C4A5A", ARCH_X, 5.45, 0),
    box(0.6, 0.12, span + 1, C.tileEdge, ARCH_X, 6.05, 0),
    ...[-2.4, -1.2, 0, 1.2, 2.4].flatMap((z) => lanternParts(ARCH_X + 0.3, 4.55, z, 0.17, z === 0 ? C.white : C.red)),
  ];
  return (
    <>
      <Baked parts={parts} inert />
      <Painted
        paint={{ text: name, bg: "#8C4A5A", fg: "#FFE9A8", w: 768, h: 128 }}
        width={span - 0.4}
        height={0.85}
        position={[ARCH_X + 0.26, 5.45, 0]}
        rotation={[0, Math.PI / 2, 0]}
      />
    </>
  );
}

/** The park beyond the east end: grass, sakura and a gate with the park's name. */
function Park({ text }: { text: string }) {
  // Two posts either side of the street, a crossbar and the name board.
  const parts = () => [
    box(0.3, 3, 0.3, C.trunk, -3.4, 1.5, 0),
    box(0.3, 3, 0.3, C.trunk, 3.4, 1.5, 0),
    box(7.1, 0.25, 0.2, C.trunk, 0, 2.65, 0),
    box(3.2, 0.7, 0.12, C.crown, 0, 3.1, 0),
  ];
  const trees = () =>
    [
      [18.5, -5.5],
      [19, 5.2],
      [26, -5],
      [25.5, 5.5],
      [28.5, -1.5],
    ].flatMap(([x, z]) => sakura(x, z));
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[STREET.maxX + 6, 0.005, 0]}>
        <planeGeometry args={[12, 20]} />
        <meshLambertMaterial color={C.park} />
      </mesh>
      <Baked parts={trees} inert />
      <group position={[STREET.maxX + 0.6, 0, 0]} rotation={[0, -Math.PI / 2, 0]} userData={{ word: "park" }}>
        <Baked parts={parts} />
        <SignText text={text} colour="#5F9E58" width={3} height={0.6} position={[0, 3.1, 0.07]} />
      </group>
    </>
  );
}

/** A cherry tree in blossom. */
function sakura(x: number, z: number): Part[] {
  return [
    part(new CylinderGeometry(0.13, 0.22, 1.9, 7), C.trunk, x, 0.95, z),
    part(new CylinderGeometry(0.06, 0.09, 1.1, 5), C.trunk, x + 0.35, 2.0, z, 0, 0, -0.6),
    part(new IcosahedronGeometry(1.05, 1), C.sakura, x, 2.65, z),
    part(new IcosahedronGeometry(0.7, 1), C.sakuraLight, x + 0.75, 2.4, z + 0.3),
    part(new IcosahedronGeometry(0.65, 1), C.sakuraLight, x - 0.6, 2.35, z - 0.35),
  ];
}

/** A Japanese vending machine: display of drinks, buttons and the drop slot. */
function vendingMachine(x: number, body: string): Part[] {
  return [
    box(0.92, 1.85, 0.7, body, x, 0.93, 0),
    box(0.78, 0.7, 0.04, "#EAF4F8", x, 1.35, 0.36),
    ...[0, 1, 2].flatMap((row) =>
      [-0.27, -0.09, 0.09, 0.27].map((dx, i) =>
        part(new CylinderGeometry(0.05, 0.05, 0.16, 6), ["#E0413A", "#2F6DB5", "#F2C94C", "#3D8B4F"][(i + row) % 4], x + dx, 1.13 + row * 0.22, 0.37),
      ),
    ),
    box(0.78, 0.06, 0.05, C.dark, x, 0.92, 0.37), // the buttons
    box(0.6, 0.16, 0.05, C.dark, x, 0.35, 0.37), // the slot
  ];
}

/** Things on the pavement that teach a word, each one draw call. */
function Thing({ thing }: { thing: (typeof THINGS)[number] }) {
  const parts = (): Part[] => {
    switch (thing.key) {
      case "vending_machine":
        return [...vendingMachine(-0.98, C.white), ...vendingMachine(0, C.red), ...vendingMachine(0.98, "#2F6DB5")];
      case "postbox":
        return [
          part(new CylinderGeometry(0.26, 0.26, 1.15, 12), C.red, 0, 0.58, 0),
          part(new SphereGeometry(0.26, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), C.red, 0, 1.15, 0),
          box(0.3, 0.05, 0.05, C.dark, 0, 0.95, -0.25),
        ];
      case "bus_stop":
        return [
          part(new CylinderGeometry(0.05, 0.05, 2.6, 6), C.lamp, -0.9, 1.3, 0.1),
          part(new CylinderGeometry(0.32, 0.32, 0.06, 16), "#2F6DB5", -0.9, 2.55, 0.1, Math.PI / 2),
          box(1.6, 0.08, 0.45, C.stall, 0.15, 0.45, 0), // the bench
          box(0.08, 0.45, 0.4, C.lamp, -0.55, 0.22, 0),
          box(0.08, 0.45, 0.4, C.lamp, 0.85, 0.22, 0),
          box(1.9, 0.06, 0.8, C.glass, 0.15, 2.2, -0.1), // the shelter roof
          box(0.06, 2.2, 0.06, C.lamp, 1.05, 1.1, -0.4),
        ];
      case "bicycle":
        // Two bicycles side by side at the rack, wheels along the street, with front baskets.
        return [-0.22, 0.22].flatMap((dz) => [
          part(new TorusGeometry(0.32, 0.035, 5, 14), C.bike, -0.45, 0.35, dz),
          part(new TorusGeometry(0.32, 0.035, 5, 14), C.bike, 0.45, 0.35, dz),
          box(0.9, 0.05, 0.05, C.bike, 0, 0.62, dz),
          box(0.05, 0.4, 0.05, C.bike, 0.25, 0.42, dz),
          box(0.28, 0.2, 0.22, C.rail, 0.6, 0.85, dz), // the basket
        ]);
      case "apple":
        return [
          box(2.4, 0.08, 1.05, C.stall, 0, 0.85, 0),
          box(0.08, 0.85, 0.08, C.stall, -1.1, 0.42, -0.45),
          box(0.08, 0.85, 0.08, C.stall, 1.1, 0.42, -0.45),
          box(0.08, 0.85, 0.08, C.stall, -1.1, 0.42, 0.45),
          box(0.08, 0.85, 0.08, C.stall, 1.1, 0.42, 0.45),
          ...[-0.8, -0.45, -0.1, 0.25].flatMap((x, i) => [
            part(new SphereGeometry(0.12, 10, 8), C.apple, x, 1.0, -0.2 + (i % 2) * 0.1),
            part(new SphereGeometry(0.12, 10, 8), C.apple, x + 0.17, 1.0, 0.12),
          ]),
          ...[0.6, 0.85].map((x) => part(new SphereGeometry(0.13, 10, 8), "#F2C94C", x, 1.0, 0)),
        ];
      case "tree":
        return sakura(0, 0);
      case "traffic_light":
        // A pedestrian signal facing across the crossing, and the street's horizontal signal.
        return [
          part(new CylinderGeometry(0.07, 0.08, 3.9, 8), C.pole, 0, 1.95, 0),
          box(0.3, 0.62, 0.22, C.dark, 0, 2.5, 0.16),
          box(0.2, 0.2, 0.02, "#E5533D", 0, 2.65, 0.28),
          box(0.2, 0.2, 0.02, "#1F3B3A", 0, 2.38, 0.28),
          box(0.06, 0.06, 1.5, C.pole, 0, 3.75, 0.75),
          box(0.22, 0.36, 1.0, C.dark, 0, 3.75, 1.35),
          ...(["#2FB8A0", "#F2C230", "#E5533D"] as const).map((c, i) =>
            part(new CylinderGeometry(0.12, 0.12, 0.04, 12), c, 0.13, 3.75, 1.02 + i * 0.32, 0, 0, Math.PI / 2),
          ),
        ];
      case "lantern":
        // A pair of red paper lanterns hung either side of the restaurant's door.
        return [-1, 1].flatMap((x) => [
          box(0.04, 0.04, 0.5, C.wire, x, 2.62, -0.25),
          box(0.02, 0.25, 0.02, C.wire, x, 2.5, -0.48),
          ...lanternParts(x, 2.05, -0.48, 0.24, C.red),
        ]);
      case "shrine":
        // A vermilion torii, a stone path with two stone lanterns, and the shrine behind.
        return [
          ...[-1.3, 1.3].map((z) => part(new CylinderGeometry(0.13, 0.15, 3.3, 10), C.vermilion, -1, 1.65, z)),
          box(0.32, 0.22, 3.9, C.wire, -1, 3.38, 0, 0, 0, 0), // kasagi, the black top beam
          box(0.28, 0.2, 3.5, C.vermilion, -1, 3.17, 0),
          box(0.2, 0.16, 3.0, C.vermilion, -1, 2.62, 0), // nuki
          box(0.08, 0.45, 0.3, C.wire, -1, 2.9, 0),
          ...[0.4, 1.2, 2.0].map((x) => box(0.6, 0.06, 0.8, C.stone, x, 0.03, 0)),
          ...[-1, 1].flatMap((z) => [
            box(0.35, 0.5, 0.35, C.stone, 1.2, 0.25, z * 1.3),
            box(0.45, 0.35, 0.45, C.stone, 1.2, 0.68, z * 1.3),
            box(0.55, 0.12, 0.55, C.stone, 1.2, 0.92, z * 1.3),
          ]),
          box(3.2, 0.5, 3.0, C.stone, 3.6, 0.25, 0),
          box(2.4, 1.8, 2.2, C.wood, 3.6, 1.4, 0),
          box(1.0, 1.4, 0.05, C.door, 2.39, 1.2, 0, 0, Math.PI / 2),
          box(1.7, 0.12, 3.0, C.tile, 3.0, 2.72, 0, 0, 0, 0.55),
          box(1.7, 0.12, 3.0, C.tile, 4.2, 2.72, 0, 0, 0, -0.55),
          box(0.12, 0.25, 3.1, C.tileEdge, 3.6, 3.15, 0),
          ...lanternParts(2.3, 2.1, -0.75, 0.15, C.white),
          ...lanternParts(2.3, 2.1, 0.75, 0.15, C.white),
        ];
      default:
        return [];
    }
  };
  return (
    <group position={[thing.x, 0, thing.z]} userData={{ word: thing.key }}>
      <Baked parts={parts} />
    </group>
  );
}

/** Nobori banners on poles against the shop fronts (writing only in the Japanese course). */
function Nobori({ japanese }: { japanese: boolean }) {
  const parts = () =>
    NOBORI.flatMap((n) => [
      part(new CylinderGeometry(0.03, 0.03, 3.2, 6), C.rail, n.x, 1.6, n.z),
      box(0.03, 0.03, 0.6, C.rail, n.x, 3.15, n.z + (n.z < 0 ? 0.3 : -0.3)),
      box(0.02, 2.4, 0.6, n.colour, n.x + 0.02, 1.95, n.z + (n.z < 0 ? 0.3 : -0.3)),
    ]);
  return (
    <>
      <Baked parts={parts} inert />
      {japanese
        ? NOBORI.flatMap((n) =>
            [1, -1].map((side) => (
              <Painted
                key={`${n.x}-${side}`}
                paint={{ text: n.text, bg: n.colour, fg: C.white, vertical: true, w: 128, h: 512 }}
                width={0.56}
                height={2.3}
                position={[n.x + 0.02 + side * 0.016, 1.95, n.z + (n.z < 0 ? 0.3 : -0.3)]}
                rotation={[0, (side * Math.PI) / 2, 0]}
              />
            )),
          )
        : null}
    </>
  );
}

/** Tall blocks of flats behind the shops, so the sky line is a city's. */
function Backdrop() {
  const blocks = [
    { x: -12, w: 7, h: 12, c: "#D9D4CC" },
    { x: -4, w: 6.5, h: 16, c: "#C9CFD6" },
    { x: 4, w: 7, h: 10, c: "#E2D6C8" },
    { x: 12, w: 6.5, h: 14, c: "#D3D8CF" },
  ];
  const parts = () =>
    [-1, 1].flatMap((side) =>
      blocks.flatMap((b, i) => {
        const x = b.x + side * (i % 2 ? 1.2 : -1.2);
        const z = side * 13;
        const face = z - side * 2.5; // the side facing the street
        const out: Part[] = [box(b.w, b.h, 5, b.c, x, b.h / 2, z)];
        for (let y = 7.2; y < b.h - 0.8; y += 2.8) {
          out.push(box(b.w - 0.5, 0.9, 0.35, "#EFECE6", x, y - 0.6, face - side * 0.2)); // balcony
          for (const dx of [-b.w / 4, b.w / 4]) out.push(box(1.4, 1.0, 0.05, "#9FB4C4", x + dx, y + 0.35, face - side * 0.03));
        }
        out.push(box(b.w + 0.2, 0.3, 5.2, C.kerb, x, b.h, z));
        return out;
      }),
    );
  return <Baked parts={parts} inert />;
}

/**
 * The street surface (a paved lane with white edge lines and yellow tactile paving, a zebra
 * crossing by the station, manholes and 止まれ painted in the Japanese course), the utility
 * poles with their street lamps, power lines and a string of lanterns across the street.
 */
function Ground({ japanese }: { japanese: boolean }) {
  const length = STREET.maxX - STREET.minX;
  const width = STREET.maxZ - STREET.minZ;
  const markings = () => [
    ...[-1.25, 1.25].map((z) => box(length, 0.01, 0.1, C.line, 0, 0.012, z)),
    ...[-1.6, 1.6].map((z) => box(length, 0.012, 0.3, C.tactile, 0, 0.012, z)),
    ...[-0.8, 0, 0.8].map((z) => box(2.0, 0.012, 0.42, C.line, CROSSING_X, 0.014, z)),
    ...[
      [-4.5, 0.4],
      [7.5, -0.5],
    ].map(([x, z]) => part(new CylinderGeometry(0.32, 0.32, 0.02, 16), C.manhole, x, 0.012, z)),
  ];
  const poles = () =>
    LAMPS.flatMap((p) => {
      const toStreet = p.z < 0 ? 1 : -1;
      return [
        part(new CylinderGeometry(0.11, 0.14, 7.6, 8), C.pole, p.x, 3.8, p.z),
        box(0.1, 0.1, 1.3, C.pole, p.x, 7.1, p.z),
        box(0.08, 0.08, 0.8, C.pole, p.x, 6.4, p.z),
        part(new CylinderGeometry(0.22, 0.22, 0.6, 10), C.frame, p.x - 0.32, 6.0, p.z), // transformer
        box(0.05, 0.05, 0.75, C.lamp, p.x, 4.3, p.z + toStreet * 0.37), // lamp arm
        box(0.22, 0.1, 0.32, C.lamp, p.x, 4.25, p.z + toStreet * 0.75),
        box(0.18, 0.03, 0.28, C.bulb, p.x, 4.19, p.z + toStreet * 0.75),
        box(0.04, 0.9, 0.32, "#2F5FA8", p.x + 0.14, 2.3, p.z), // a pole advertisement
      ];
    });
  const wires = () => {
    const out: Part[] = [];
    for (const zSide of [STREET.minZ + 0.35, STREET.maxZ - 0.35]) {
      const xs = LAMPS.filter((p) => p.z === zSide).map((p) => p.x).sort((a, b) => a - b);
      const ends = xs; // pole to pole
      for (let i = 1; i < ends.length; i++) {
        for (const [dz, y] of [[-0.55, 7.12], [0.55, 7.12], [0, 6.42]] as const) {
          out.push(...cable(new Vector3(ends[i - 1], y, zSide + dz), new Vector3(ends[i], y, zSide + dz), 0.35, 0.015, C.wire));
        }
      }
    }
    for (const x of [-3, 9]) out.push(...cable(new Vector3(x, 7.0, STREET.minZ + 0.35), new Vector3(x, 7.0, STREET.maxZ - 0.35), 0.45, 0.015, C.wire));
    // A festival string of lanterns across the street.
    for (const x of [-7.5, 4.5]) {
      const a = new Vector3(x, 4.7, STREET.minZ);
      const b = new Vector3(x, 4.7, STREET.maxZ);
      out.push(...cable(a, b, 0.4, 0.012, C.wire));
      const pts = sag(a, b, 0.4, 8);
      pts.slice(1, -1).forEach((p, i) => out.push(...lanternParts(p.x, p.y - 0.28, p.z, 0.15, i % 2 ? C.white : C.red)));
    }
    return out;
  };
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => undefined}>
        <planeGeometry args={[length, width]} />
        <meshLambertMaterial color={C.pavement} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow raycast={() => undefined}>
        <planeGeometry args={[length, 2.6]} />
        <meshLambertMaterial color={C.road} />
      </mesh>
      <Baked parts={markings} inert />
      <Baked parts={poles} inert />
      <Baked parts={wires} inert />
      {japanese ? (
        <Painted
          paint={{ text: "止まれ", bg: null, fg: C.line, w: 512, h: 192 }}
          width={2.1}
          height={0.8}
          position={[CROSSING_X + 2.3, 0.016, 0]}
          rotation={[-Math.PI / 2, 0, Math.PI / 2]}
        />
      ) : null}
    </>
  );
}

const PEOPLE = {
  // 14 Dec: the street's own people, not the café's (Kenney Mini Characters).
  passerby: { model: "stranger", colour: undefined },
  shopkeeper: { model: "grocer", colour: undefined },
  hana: { model: "hanaModel", colour: undefined },
} as const;

function People({ player, staticScene }: { player: MutableRefObject<Point>; staticScene: boolean }) {
  return (
    <>
      {STREET_NPCS.map((npc) =>
        npc.id === "lotl" ? (
          <LotlNpc key={npc.id} npc={npc} player={player} staticScene={staticScene} completed={false} />
        ) : (
          <Character
            key={npc.id}
            npc={npc}
            model={PEOPLE[npc.id].model}
            colour={PEOPLE[npc.id].colour}
            player={player}
            staticScene={staticScene}
          />
        ),
      )}
    </>
  );
}

function pickOf(root: Object3D): StreetPick {
  if (root.userData.door) return { door: "cafe" };
  if (root.userData.npc) return { npc: root.userData.npc as StreetNpcId };
  return { word: root.userData.word as StreetWordKey };
}

export function StreetScene({ input, touch, onHover, staticScene, player, pickRef, onFirstFrame, words, language }: Props) {
  const mountedAt = useRef(performance.now()).current;
  useWorldPicking<StreetPick>({
    input,
    touch,
    onHover,
    staticScene,
    player,
    pickRef,
    onFirstFrame,
    pickOf,
    pickDistance: 12, // signs are read from across the street
    pulseRange: 3,
  });
  const sign = (key: StreetWordKey) => signText(words[key], language);

  return (
    <>
      <color attach="background" args={[new Color(C.sky)]} />
      <fog attach="fog" args={[C.sky, 30, 60]} />
      <StatsProbe world="street" mountedAt={mountedAt} />
      <hemisphereLight args={["#FFF4E6", "#B9A58C", 1.25]} />
      <Sun />
      <Ground japanese={language === "ja"} />
      <Backdrop />
      <Arch name={language === "ja" ? "ロトル商店街" : "Lotl"} />
      <Nobori japanese={language === "ja"} />
      {SHOPS.map((shop) => (
        <ShopFront key={shop.key} shop={shop} text={sign(shop.key)} />
      ))}
      <Station text={sign("station")} />
      <Park text={sign("park")} />
      {THINGS.map((thing, i) => (
        <Thing key={`${thing.key}-${i}`} thing={thing} />
      ))}
      {/* People keep moving under reduce motion (14 Dec): only the camera bob stops. */}
      <People player={player} staticScene={false} />
      <StandingShadows />
      {DECOR.map((d, i) =>
        d.fit ? (
          <Fitted key={i} model={d.model} fit={d.fit} position={[d.x, 0, d.z]} rotation={d.rotation} word={d.word} />
        ) : (
          <Prop key={i} model={d.model as never} position={[d.x, 0, d.z]} rotation={d.rotation} word={d.word as never} />
        ),
      )}
      <Passersby player={player} />
    </>
  );
}
