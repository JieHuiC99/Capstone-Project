import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import {
  Box3,
  Color,
  DataTexture,
  RepeatWrapping,
  Raycaster,
  RGBAFormat,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Object3D,
} from "three";

import type { CafeWordKey } from "../cafe-state";
import { CeilingFans, CounterItems, Pictures, StringLights, TableSettings } from "./decor";
import { pulseSoftGlow, setGlow, tappableRoot } from "./highlight";
import type { CafeInput } from "./input";
import { KEN_DESK, ROOM, TABLES, type NpcId, type Point } from "./layout";
import { CafeNpcs } from "./npcs";
import { Prop, Word } from "./props";

/**
 * The café: a room shell from simple shapes (floor, walls, door, windows' frames, menu board,
 * pastry case, clock) furnished with Kenney's CC0 furniture models. Objects that teach a word
 * carry `userData.word`; NPCs carry `userData.npc`. A tap is a raycast from the camera (see
 * `pickRef`), so picking works the same with a mouse on web and a finger on Android.
 */

export type Pick = { word: CafeWordKey } | { npc: NpcId } | null;

type Props = {
  input: CafeInput;
  /** Touch screen (no hover): flash tapped things and softly pulse the ones nearby. */
  touch: boolean;
  /** What the mouse is over (web), whenever that changes. */
  onHover?: (pick: Pick) => void;
  partnerTurns: number;
  completed: boolean;
  staticScene: boolean;
  player: MutableRefObject<Point>;
  pickRef: MutableRefObject<((nx: number, ny: number) => Pick) | null>;
  onFirstFrame?: () => void;
};

const C = {
  sky: "#CDE8F5",
  wall: "#FBF1E4",
  wainscot: "#9C6B45",
  ceiling: "#FFF9F2",
  trim: "#6E4A2F",
  board: "#33403A",
  chalk: "#F7F3E8",
  glass: "#DDF3F7",
  cake: "#FFF1D6",
  cream: "#FF8FA3",
  choc: "#6B4226",
  cup: "#FFFFFF",
  door: "#8C5A3A",
  clock: "#FFFFFF",
};

const PICK_DISTANCE = 7; // m: no reading labels across the room
const PULSE_RANGE = 2.5; // m: things this close glow softly on touch screens

/** Wooden floor planks, drawn into a small texture in code (no image files). */
function usePlankTexture() {
  return useMemo(() => {
    const w = 64;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const plank = Math.floor(y / 16);
      const seam = y % 16 === 0;
      for (let x = 0; x < w; x++) {
        const offsetSeam = (x + plank * 23) % 64 === 0;
        const grain = Math.sin((x + plank * 31) * 0.35) * 6 + ((x * 7 + y * 13) % 9);
        const base = plank % 3 === 1 ? 176 : 196;
        const tone = plank % 2 ? 0.93 : 1;
        const i = (y * w + x) * 4;
        const dark = seam || offsetSeam ? 0.62 : 1;
        data[i] = Math.min(255, (base + grain) * tone * dark);
        data[i + 1] = Math.min(255, (base * 0.74 + grain) * tone * dark);
        data[i + 2] = Math.min(255, (base * 0.5 + grain * 0.5) * tone * dark);
        data[i + 3] = 255;
      }
    }
    const tex = new DataTexture(data, w, h, RGBAFormat);
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
    tex.repeat.set(6, 5);
    tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

function RoomShell() {
  const planks = usePlankTexture();
  const { minX, maxX, minZ, maxZ, height } = ROOM;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshLambertMaterial map={planks} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, height, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshLambertMaterial color={C.ceiling} />
      </mesh>

      {/* back wall (counter side) and front wall (door side) */}
      <mesh position={[0, height / 2, minZ - 0.05]}>
        <boxGeometry args={[width, height, 0.1]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      <mesh position={[0, height / 2, maxZ + 0.05]}>
        <boxGeometry args={[width, height, 0.1]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      {/* right wall */}
      <mesh position={[maxX + 0.05, height / 2, 0]}>
        <boxGeometry args={[0.1, height, depth]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      {/* left wall: solid up to z = 1, then two window panels (kit models) and a lintel */}
      <mesh position={[minX - 0.05, height / 2, (minZ + 1) / 2]}>
        <boxGeometry args={[0.1, height, 1 - minZ]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      <mesh position={[minX - 0.05, (height + 2.58) / 2, 3]}>
        <boxGeometry args={[0.1, height - 2.58, 4]} />
        <meshLambertMaterial color={C.wall} />
      </mesh>
      <Word word="window" position={[minX, 0, 2]} rotation={[0, Math.PI / 2, 0]}>
        <Prop model="wallWindow" position={[0, 0, 0]} />
      </Word>
      <Word word="window" position={[minX, 0, 4]} rotation={[0, Math.PI / 2, 0]}>
        <Prop model="wallWindow" position={[0, 0, 0]} />
      </Word>

      {/* wood panelling along the walls */}
      {[
        { p: [0, 0.45, minZ + 0.01], s: [width, 0.9, 0.04] },
        { p: [0, 0.45, maxZ - 0.01], s: [width, 0.9, 0.04] },
        { p: [maxX - 0.01, 0.45, 0], s: [0.04, 0.9, depth] },
        { p: [minX + 0.01, 0.45, (minZ + 1) / 2], s: [0.04, 0.9, 1 - minZ] },
      ].map(({ p, s }, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <boxGeometry args={s as [number, number, number]} />
          <meshLambertMaterial color={C.wainscot} />
        </mesh>
      ))}

      {/* the door */}
      <Word word="door" position={[4, 0, maxZ - 0.06]}>
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[1.1, 2.2, 0.08]} />
          <meshLambertMaterial color={C.door} />
        </mesh>
        <mesh position={[0, 1.45, -0.05]}>
          <boxGeometry args={[0.7, 0.9, 0.02]} />
          <meshLambertMaterial color={C.sky} />
        </mesh>
        <mesh position={[-0.42, 1.05, -0.07]}>
          <sphereGeometry args={[0.05, 8, 6]} />
          <meshLambertMaterial color="#E8C547" />
        </mesh>
      </Word>

      {/* wall clock on the right wall */}
      <Word word="clock" position={[maxX - 0.06, 2.3, -1.2]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.32, 0.32, 0.06, 20]} />
          <meshLambertMaterial color={C.clock} />
        </mesh>
        <mesh position={[0, 0.08, 0.04]}>
          <boxGeometry args={[0.03, 0.18, 0.01]} />
          <meshBasicMaterial color={C.trim} />
        </mesh>
        <mesh position={[0.06, 0, 0.04]} rotation={[0, 0, -Math.PI / 2]}>
          <boxGeometry args={[0.03, 0.13, 0.01]} />
          <meshBasicMaterial color={C.trim} />
        </mesh>
      </Word>
    </>
  );
}

/** The counter, the barista's kitchen and the menu board. */
function Counter({ completed }: { completed: boolean }) {
  const barXs = [-4.3, -3.44, -2.58, -1.72, -0.86];
  return (
    <>
      {barXs.map((x) => (
        <Prop key={x} model="bar" position={[x, 0, -2.6]} rotation={Math.PI} />
      ))}
      <Prop model="barEnd" position={[-0.32, 0, -2.6]} rotation={Math.PI} />

      {/* pastry case on the counter */}
      <Word word="cake" position={[-1.0, 0.86, -2.62]}>
        <mesh position={[0, 0.22, 0]}>
          <boxGeometry args={[0.9, 0.44, 0.5]} />
          <meshLambertMaterial color={C.glass} transparent opacity={0.35} />
        </mesh>
        {[-0.25, 0, 0.25].map((x, i) => (
          <group key={x} position={[x, 0.02, 0]}>
            <mesh position={[0, 0.07, 0]}>
              <cylinderGeometry args={[0.1, 0.1, 0.14, 12]} />
              <meshLambertMaterial color={i === 1 ? C.choc : C.cake} />
            </mesh>
            <mesh position={[0, 0.17, 0]}>
              <sphereGeometry args={[0.035, 8, 6]} />
              <meshLambertMaterial color={C.cream} />
            </mesh>
          </group>
        ))}
      </Word>

      {/* a stack of cups by the till */}
      <Word word="cup" position={[-3.3, 0.86, -2.65]}>
        {[0, 0.11, 0.22].map((y) => (
          <mesh key={y} position={[0, y + 0.05, 0]}>
            <cylinderGeometry args={[0.07, 0.055, 0.1, 10]} />
            <meshLambertMaterial color={C.cup} />
          </mesh>
        ))}
      </Word>
      <Prop model="plantSmall" position={[-4.4, 0.86, -2.6]} word="plant" />

      {/* stools at the far end of the counter */}
      <Prop model="stool" position={[-4.5, 0, -1.95]} />
      <Prop model="stool" position={[-3.8, 0, -1.95]} />

      {/* back cabinets with the coffee machine, blender and toaster */}
      {[-5.4, -4.54, -2.82, -1.96, -1.1, -0.24].map((x) => (
        <Prop key={x} model="cabinet" position={[x, 0, -4.72]} />
      ))}
      <Prop model="sink" position={[-3.68, 0, -4.72]} />
      <Prop model="microwave" position={[-5.4, 0.9, -4.75]} word="microwave" />
      <Prop model="box" position={[-5.25, 0, -3.5]} rotation={0.3} />
      <Prop model="plantSmall3" position={[-0.5, 0.86, -2.62]} word="plant" />
      <Prop model="coffeeMachine" position={[-2.6, 0.9, -4.75]} word="coffee" />
      <Prop model="coffeeMachine" position={[-1.6, 0.9, -4.75]} word="coffee" />
      <Prop model="blender" position={[-4.4, 0.9, -4.75]} />
      <Prop model="toaster" position={[-0.4, 0.9, -4.75]} />
      {[-5.4, -4.54].map((x) => (
        <Prop key={x} model="cabinetUpper" position={[x, 1.55, -4.8]} />
      ))}

      {/* the kitchen corner on the right of the counter */}
      <Prop model="fridge" position={[0.95, 0, -4.7]} word="fridge" />
      <Prop model="cabinet" position={[1.85, 0, -4.72]} />
      <Prop model="cabinet" position={[2.71, 0, -4.72]} />
      <Prop model="cabinetUpperDouble" position={[1.85, 1.55, -4.8]} />
      <Prop model="cabinetUpperDouble" position={[2.71, 1.55, -4.8]} />
      <Prop model="bin" position={[3.15, 0, -4.4]} word="bin" scale={1.6} />

      {/* menu board above the coffee machines */}
      <Word word="menu" position={[-2.1, 2.3, ROOM.minZ + 0.06]}>
        <mesh>
          <boxGeometry args={[2.4, 1.2, 0.06]} />
          <meshLambertMaterial color={C.trim} />
        </mesh>
        <mesh position={[0, 0, 0.035]}>
          <planeGeometry args={[2.2, 1.0]} />
          <meshLambertMaterial color={C.board} />
        </mesh>
        {[0.3, 0.1, -0.1, -0.3].map((y, i) => (
          <mesh key={y} position={[-0.25 + (i % 2) * 0.1, y, 0.04]}>
            <planeGeometry args={[1.3 - i * 0.12, 0.06]} />
            <meshBasicMaterial color={C.chalk} />
          </mesh>
        ))}
        {[0.3, 0.1, -0.1, -0.3].map((y) => (
          <mesh key={`p${y}`} position={[0.8, y, 0.04]}>
            <planeGeometry args={[0.3, 0.06]} />
            <meshBasicMaterial color="#F2C94C" />
          </mesh>
        ))}
      </Word>

      {/* on completion: the learner's coffee waits on the counter */}
      {completed && (
        <Word word="coffee" position={[-2.0, 0.86, -2.45]}>
          <mesh position={[0, 0.07, 0]}>
            <cylinderGeometry args={[0.09, 0.07, 0.14, 12]} />
            <meshLambertMaterial color={C.cup} />
          </mesh>
          <mesh position={[0, 0.141, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.08, 12]} />
            <meshLambertMaterial color={C.choc} />
          </mesh>
          <mesh position={[0.11, 0.07, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.04, 0.014, 6, 10]} />
            <meshLambertMaterial color={C.cup} />
          </mesh>
          <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.15, 14]} />
            <meshLambertMaterial color={C.cup} />
          </mesh>
        </Word>
      )}
    </>
  );
}

/** Tables, chairs, lamps, the sofa corner, bookcase and plants. */
function Seating() {
  return (
    <>
      {TABLES.map((t, i) => (
        <group key={i}>
          <Prop model="tableRound" position={[t.x, 0, t.z]} word="table" />
          <Prop model="chair" position={[t.x - 0.8, 0, t.z]} rotation={Math.PI / 2} word="chair" />
          <Prop model="chair" position={[t.x + 0.8, 0, t.z]} rotation={-Math.PI / 2} word="chair" />
          <Prop model="lamp" position={[t.x, ROOM.height - 0.46, t.z]} word="lamp" />
        </group>
      ))}
      <Prop model="rug" position={[TABLES[1].x, 0.005, TABLES[1].z]} />
      {/* a glass of water on Lotl's table */}
      <Word word="water" position={[TABLES[2].x + 0.25, 0.74, TABLES[2].z + 0.15]}>
        <mesh position={[0, 0.07, 0]}>
          <cylinderGeometry args={[0.05, 0.045, 0.14, 10]} />
          <meshLambertMaterial color={C.glass} transparent opacity={0.6} />
        </mesh>
      </Word>

      {/* sofa corner by the right wall */}
      <Prop model="sofa" position={[5.5, 0, 1]} rotation={-Math.PI / 2} word="sofa" />
      <Prop model="coffeeTable" position={[4.42, 0, 1]} rotation={Math.PI / 2} word="table" />
      <Prop model="radio" position={[4.42, 0.46, 1.25]} rotation={-Math.PI / 2} scale={1.1} />

      {/* bookcase on the left wall */}
      <Prop model="bookcase" position={[-5.72, 0, 0]} rotation={Math.PI / 2} />
      <Prop model="books" position={[-5.72, 0.8, -0.2]} rotation={Math.PI / 2} word="book" />
      <Prop model="books" position={[-5.72, 0.42, 0.25]} rotation={Math.PI / 2} word="book" />
      <Prop model="speaker" position={[-5.72, 0.8, 0.35]} rotation={Math.PI / 2} />

      {/* cushions on the sofa, wall lamps either side of the picture above it */}
      <Prop model="pillow" position={[5.62, 0.42, 0.45]} rotation={-Math.PI / 2} word="pillow" />
      <Prop model="pillow" position={[5.62, 0.42, 1.55]} rotation={-Math.PI / 2} word="pillow" />
      <Prop model="lampWall" position={[ROOM.maxX - 0.16, 1.95, 0]} rotation={-Math.PI / 2} word="lamp" />
      <Prop model="lampWall" position={[ROOM.maxX - 0.16, 1.95, 2]} rotation={-Math.PI / 2} word="lamp" />
      <Prop model="lampWall" position={[ROOM.minX + 0.16, 1.95, -0.2]} rotation={Math.PI / 2} word="lamp" />

      {/* the reading nook in the back-right corner */}
      <Prop model="glassTable" position={[4.9, 0, -2.7]} rotation={Math.PI / 2} word="table" />
      <Prop model="loungeChair" position={[4.9, 0, -1.55]} rotation={Math.PI} word="chair" />
      <Prop model="loungeChair" position={[4.9, 0, -3.85]} word="chair" />
      <Prop model="books" position={[4.85, 0.46, -2.95]} rotation={0.4} word="book" />
      <Prop model="plantSmall2" position={[4.95, 0.46, -2.35]} word="plant" />
      <Prop model="floorLamp" position={[5.7, 0, -0.75]} word="lamp" />

      {/* Ken's laptop table under the first window */}
      <Prop model="sideTable" position={[KEN_DESK.x, 0, KEN_DESK.z]} rotation={Math.PI / 2} word="table" />
      <Prop model="laptop" position={[KEN_DESK.x + 0.02, 0.77, KEN_DESK.z - 0.15]} rotation={Math.PI / 2} word="laptop" />
      <Word word="cup" position={[KEN_DESK.x, 0.77, KEN_DESK.z + 0.32]}>
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[0.055, 0.045, 0.1, 12]} />
          <meshLambertMaterial color={C.cup} />
        </mesh>
      </Word>

      {/* the bench and doormat by the door, the tall bookcase on the front wall */}
      <Prop model="bench" position={[1.8, 0, 4.78]} rotation={Math.PI} word="chair" />
      <Prop model="bench" position={[2.6, 0, 4.78]} rotation={Math.PI} word="chair" />
      <Prop model="doormat" position={[4, 0.004, 4.55]} />
      <Prop model="bookcaseTall" position={[-3.0, 0, 4.72]} rotation={Math.PI} />
      <Prop model="books" position={[-3.1, 0.88, 4.7]} rotation={Math.PI} word="book" />
      <Prop model="books" position={[-2.85, 1.3, 4.7]} rotation={Math.PI} word="book" />
      <Prop model="plantSmall" position={[-3.0, 1.76, 4.72]} word="plant" />

      {/* plants and the coat rack */}
      <Prop model="plant" position={[-5.5, 0, 4.5]} word="plant" />
      <Prop model="plant" position={[5.5, 0, -4.5]} word="plant" />
      <Prop model="coatRack" position={[5.4, 0, 4.4]} />
    </>
  );
}

function pickOf(root: Object3D | null): Pick {
  if (!root) return null;
  if (root.userData.npc) return { npc: root.userData.npc as NpcId };
  return { word: root.userData.word as CafeWordKey };
}

/** Every word-teaching object (not NPCs) with its centre, for the touch-screen pulse. */
function wordObjects(scene: Object3D) {
  const found: { root: Object3D; centre: Vector3 }[] = [];
  scene.traverse((o) => {
    if (!o.userData.word || tappableRoot(o.parent) !== null) return; // outermost only
    found.push({ root: o, centre: new Box3().setFromObject(o).getCenter(new Vector3()) });
  });
  return found;
}

export function CafeScene({
  input,
  touch,
  onHover,
  partnerTurns,
  completed,
  staticScene,
  player,
  pickRef,
  onFirstFrame,
}: Props) {
  const { camera, scene } = useThree();
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);

  /** The tappable thing under a point of the view (-1..1 each way), within reach. */
  const objectAt = useMemo(
    () => (nx: number, ny: number) => {
      pointer.set(nx, ny);
      raycaster.setFromCamera(pointer, camera);
      raycaster.far = PICK_DISTANCE;
      const [hit] = raycaster.intersectObjects(scene.children, true);
      return tappableRoot(hit?.object ?? null);
    },
    [camera, scene, raycaster, pointer],
  );

  useLayoutEffect(() => {
    pickRef.current = (nx, ny) => pickOf(objectAt(nx, ny));
    return () => {
      pickRef.current = null;
    };
  }, [objectAt, pickRef]);

  const first = useRef(false);
  const glow = useRef({
    frame: 0,
    time: 0,
    hovered: null as Object3D | null,
    flashed: null as { root: Object3D; until: number } | null,
    nearby: [] as { root: Object3D; centre: Vector3 }[],
  });

  useFrame((_, delta) => {
    if (!first.current) {
      first.current = true;
      onFirstFrame?.();
    }
    const g = glow.current;
    g.frame += 1;
    g.time += Math.min(delta, 0.1);

    if (!touch) {
      // Web: the thing under the mouse glows (checked every few frames; the view moves too).
      if (g.frame % 3 !== 0) return;
      const root = input.hover && !input.paused ? objectAt(input.hover.x, input.hover.y) : null;
      if (root === g.hovered) return;
      if (g.hovered) setGlow(g.hovered, "off");
      if (root) setGlow(root, "strong");
      g.hovered = root;
      onHover?.(pickOf(root));
      return;
    }

    // Touch: a tapped thing flashes, and things within reach pulse softly.
    if (input.flash) {
      const root = objectAt(input.flash.x, input.flash.y);
      input.flash = null;
      if (g.flashed) setGlow(g.flashed.root, "off");
      g.flashed = root ? { root, until: g.time + 0.6 } : null;
      if (root) setGlow(root, "strong");
    }
    if (g.flashed && g.time > g.flashed.until) {
      setGlow(g.flashed.root, "off");
      g.flashed = null;
    }
    if (staticScene) return;
    if (g.frame % 120 === 1) g.nearby = wordObjects(scene);
    if (g.frame % 10 === 0) {
      const p = player.current;
      for (const { root, centre } of g.nearby) {
        if (root === g.flashed?.root) continue;
        const close = Math.hypot(centre.x - p.x, centre.z - p.z) < PULSE_RANGE;
        setGlow(root, close && !input.paused ? "soft" : "off");
      }
    }
    pulseSoftGlow(g.time);
  });

  return (
    <>
      <color attach="background" args={[new Color(C.sky)]} />
      <hemisphereLight args={["#FFFFFF", "#C9A27E", 1.25]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[-6, 8, 4]} intensity={1.3} />
      <RoomShell />
      <Counter completed={completed} />
      <CounterItems />
      <Seating />
      <TableSettings />
      <Pictures />
      <StringLights />
      <CeilingFans spin={!staticScene} />
      <CafeNpcs partnerTurns={partnerTurns} completed={completed} staticScene={staticScene} player={player} />
    </>
  );
}
