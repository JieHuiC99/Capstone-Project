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
import { useWorldPicking } from "../picking";
import { StatsProbe } from "../stats-probe";
import { LAMPS, SHOP_WIDTH, SHOPS, STREET, STREET_NPCS, THINGS, type Shop, type StreetNpcId } from "./layout";
import { signText, type StreetWordKey } from "./words";

/**
 * Lotl Street, built in code from simple shapes with flat colours (no textures or model files
 * except the three Kenney characters the café already ships). Each shop front is baked into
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
  sky: "#CDE8F5",
  pavement: "#E9E1D3",
  paving: "#DCCFBC",
  kerb: "#C9BBA6",
  glass: "#CFE9F2",
  door: "#5A3E36",
  dark: "#4A2F3B",
  park: "#BFDDA5",
  trunk: "#8B6B4A",
  crown: "#6FAE6A",
  red: "#D9473B",
  white: "#FFFFFF",
  teal: "#2EC4B6",
  apple: "#E0413A",
  stall: "#B98352",
  bike: "#3B6FB6",
  lamp: "#5B5F73",
  bulb: "#FFF4C2",
};

type Part = { geo: BufferGeometry; colour: string };

const tmp = { m: new Matrix4(), q: new Quaternion(), e: new Euler(), s: new Vector3(1, 1, 1), p: new Vector3() };

/** A shape moved into place and given a flat colour, ready to be merged. */
function part(geo: BufferGeometry, colour: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Part {
  tmp.q.setFromEuler(tmp.e.set(rx, ry, rz));
  geo.applyMatrix4(tmp.m.compose(tmp.p.set(x, y, z), tmp.q, tmp.s));
  return { geo, colour };
}

const box = (w: number, h: number, d: number, colour: string, x: number, y: number, z: number, rx = 0, ry = 0) =>
  part(new BoxGeometry(w, h, d), colour, x, y, z, rx, ry);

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
  return <mesh geometry={geometry} material={BAKED} raycast={inert ? () => undefined : undefined} />;
}

/** The word painted on a sign (web only: Android's GL has no 2D canvas to paint with). */
function useSignTexture(text: string, colour: string) {
  return useMemo(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 512, 128);
    let size = 84;
    const font = (px: number) => `bold ${px}px "Hiragino Sans", "Yu Gothic", "Microsoft YaHei", "Malgun Gothic", sans-serif`;
    ctx.font = font(size);
    while (ctx.measureText(text).width > 470 && size > 28) ctx.font = font((size -= 4));
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 68);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [text, colour]);
}

function SignText({ text, colour, width, height, position }: { text: string; colour: string; width: number; height: number; position: [number, number, number] }) {
  const texture = useSignTexture(text, colour);
  if (!texture) return null;
  return (
    <mesh position={position}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

/** One shop: its front faces the street (north side faces +z, south side is turned round). */
function ShopFront({ shop, text }: { shop: Shop; text: string }) {
  const w = SHOP_WIDTH - 0.12;
  const h = shop.height;
  const z = shop.side === "north" ? STREET.minZ : STREET.maxZ;
  const isCafe = shop.key === "cafe";
  const parts = () => {
    const out: Part[] = [
      box(w, h, STREET.shopDepth, shop.wall, 0, h / 2, -STREET.shopDepth / 2),
      box(w + 0.1, 0.25, 0.3, shop.accent, 0, h - 0.1, 0.05), // the roof edge
      box(w, 0.35, 0.04, C.kerb, 0, 0.17, 0.02), // the base
      box(1.7, 1.5, 0.06, C.glass, -1.95, 1.45, 0.03),
      box(1.7, 1.5, 0.06, C.glass, 1.95, 1.45, 0.03),
      box(1.9, 0.1, 0.12, shop.accent, -1.95, 0.68, 0.06), // window sills
      box(1.9, 0.1, 0.12, shop.accent, 1.95, 0.68, 0.06),
      box(5.6, 0.1, 1.15, shop.accent, 0, 2.72, 0.52, 0.28), // the awning, sloping out
      box(3.7, 0.82, 0.1, shop.accent, 0, 3.45, 0.06), // the sign board
    ];
    if (!isCafe) out.push(box(1.3, 2.3, 0.08, C.door, 0, 1.15, 0.04));
    if (h >= 5) {
      out.push(box(1, 0.8, 0.05, C.glass, -2.3, h - 0.9, 0.03), box(1, 0.8, 0.05, C.glass, 2.3, h - 0.9, 0.03));
    }
    return out;
  };
  return (
    <group position={[shop.x, 0, z]} rotation={[0, shop.side === "north" ? 0 : Math.PI, 0]} userData={{ word: shop.key }}>
      <Baked parts={parts} />
      <SignText text={text} colour={shop.accent} width={3.4} height={0.68} position={[0, 3.45, 0.12]} />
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
  ];
  return (
    <group position={[STREET.minX, 0, 0]} rotation={[0, Math.PI / 2, 0]} userData={{ word: "station" }}>
      <Baked parts={parts} />
      <SignText text={text} colour="#8C4A5A" width={4.1} height={0.78} position={[0, 3.6, 0.13]} />
    </group>
  );
}

/** The park beyond the east end: grass and a gate with the park's name. */
function Park({ text }: { text: string }) {
  // Two posts either side of the street, a crossbar and the name board.
  const parts = () => [
    box(0.3, 3, 0.3, C.trunk, -3.4, 1.5, 0),
    box(0.3, 3, 0.3, C.trunk, 3.4, 1.5, 0),
    box(7.1, 0.25, 0.2, C.trunk, 0, 2.65, 0),
    box(3.2, 0.7, 0.12, C.crown, 0, 3.1, 0),
  ];
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[STREET.maxX + 6, 0.005, 0]}>
        <planeGeometry args={[12, 20]} />
        <meshLambertMaterial color={C.park} />
      </mesh>
      <group position={[STREET.maxX + 0.6, 0, 0]} rotation={[0, -Math.PI / 2, 0]} userData={{ word: "park" }}>
        <Baked parts={parts} />
        <SignText text={text} colour="#5F9E58" width={3} height={0.6} position={[0, 3.1, 0.07]} />
      </group>
    </>
  );
}

/** Things on the pavement that teach a word, each one draw call. */
function Thing({ thing }: { thing: (typeof THINGS)[number] }) {
  const parts = (): Part[] => {
    switch (thing.key) {
      case "vending_machine":
        return [
          box(0.95, 1.85, 0.7, C.white, 0, 0.93, 0),
          box(0.75, 0.9, 0.04, C.teal, 0, 1.25, 0.36),
          box(0.6, 0.15, 0.04, C.dark, 0, 0.35, 0.36),
        ];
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
        ];
      case "bicycle":
        // Two bicycles side by side at the rack, wheels along the street.
        return [-0.22, 0.22].flatMap((dz) => [
          part(new TorusGeometry(0.32, 0.035, 5, 14), C.bike, -0.45, 0.35, dz),
          part(new TorusGeometry(0.32, 0.035, 5, 14), C.bike, 0.45, 0.35, dz),
          box(0.9, 0.05, 0.05, C.bike, 0, 0.62, dz),
          box(0.05, 0.4, 0.05, C.bike, 0.25, 0.42, dz),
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
        return [
          part(new CylinderGeometry(0.15, 0.22, 1.8, 7), C.trunk, 0, 0.9, 0),
          part(new IcosahedronGeometry(1.1, 0), C.crown, 0, 2.5, 0),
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

/** Pavement, the paved centre strip and the street lamps (decoration: taps pass through). */
function Ground() {
  const lamps = () =>
    LAMPS.flatMap((p) => [
      part(new CylinderGeometry(0.07, 0.09, 3.4, 6), C.lamp, p.x, 1.7, p.z),
      part(new SphereGeometry(0.2, 10, 8), C.bulb, p.x, 3.5, p.z),
    ]);
  const length = STREET.maxX - STREET.minX;
  const width = STREET.maxZ - STREET.minZ;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
        <planeGeometry args={[length, width]} />
        <meshLambertMaterial color={C.pavement} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} raycast={() => undefined}>
        <planeGeometry args={[length, 2.2]} />
        <meshLambertMaterial color={C.paving} />
      </mesh>
      <Baked parts={lamps} inert />
    </>
  );
}

const PEOPLE = {
  passerby: { model: "ken", colour: "#B9D4FF" },
  shopkeeper: { model: "barista", colour: "#FFE0B0" },
  hana: { model: "yuki", colour: "#FFD0E0" },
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
      <hemisphereLight args={["#FFFFFF", "#C9B79E", 1.3]} />
      <directionalLight position={[8, 14, 6]} intensity={1.4} />
      <Ground />
      {SHOPS.map((shop) => (
        <ShopFront key={shop.key} shop={shop} text={sign(shop.key)} />
      ))}
      <Station text={sign("station")} />
      <Park text={sign("park")} />
      {THINGS.map((thing, i) => (
        <Thing key={`${thing.key}-${i}`} thing={thing} />
      ))}
      <People player={player} staticScene={staticScene} />
    </>
  );
}
