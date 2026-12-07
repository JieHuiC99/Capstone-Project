import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { BufferGeometry, Float32BufferAttribute, type Group, type Mesh } from "three";

import { palette } from "@/theme";

/**
 * The web hero's 3D scene (ADR-026), loaded lazily by `hero-3d.web.tsx`: a glossy pink globe
 * wrapped in a shell of dots, two tilted orbit rings with a glowing bead each, on a soft platform.
 * Primitives only, no model files. With reduced motion everything stands still.
 */

/** Points spread evenly on a sphere (Fibonacci lattice): the "dotted map" look of a globe. */
function dottedShell(count: number, radius: number): BufferGeometry {
  const positions: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * i;
    positions.push(Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

function Orbit({
  radius,
  tilt,
  speed,
  color,
  still,
}: {
  radius: number;
  tilt: [number, number, number];
  speed: number;
  color: string;
  still: boolean;
}) {
  const bead = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!bead.current) return;
    const t = still ? 0.8 : clock.getElapsedTime() * speed;
    bead.current.position.set(Math.cos(t) * radius, 0, Math.sin(t) * radius);
  });
  return (
    <group rotation={tilt}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.012, 8, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} />
      </mesh>
      <mesh ref={bead}>
        <sphereGeometry args={[0.07, 16, 12]} />
        <meshBasicMaterial color="#FFFFFF" />
      </mesh>
    </group>
  );
}

/** Drag state shared by the canvas (pointer events) and the globe (each frame). */
type Drag = { active: boolean; x: number; y: number; dx: number; dy: number };

function Globe({ drag }: { drag: { current: Drag } }) {
  const still = useReducedMotion();
  const spin = useRef<Group>(null);
  const tiltRef = useRef<Group>(null);
  const shell = useMemo(() => dottedShell(900, 1.03), []);
  useFrame((_, delta) => {
    const d = drag.current;
    if (spin.current) {
      // Dragging turns the globe; when let go it keeps turning slowly from where it was left.
      spin.current.rotation.y += d.dx * 0.01 + (d.active || still ? 0 : delta * 0.25);
    }
    if (tiltRef.current) {
      const x = tiltRef.current.rotation.x + d.dy * 0.006;
      tiltRef.current.rotation.x = Math.max(-0.5, Math.min(0.5, x));
    }
    d.dx = 0;
    d.dy = 0;
  });
  return (
    <group position={[0, 0.55, 0]} ref={tiltRef}>
      <group ref={spin}>
        <mesh>
          <sphereGeometry args={[1, 64, 48]} />
          <meshPhysicalMaterial
            color="#F7A1BC"
            emissive={palette.rose}
            emissiveIntensity={0.32}
            roughness={0.25}
            metalness={0.05}
            clearcoat={1}
            clearcoatRoughness={0.2}
          />
        </mesh>
        <points geometry={shell}>
          <pointsMaterial color="#FFFFFF" size={0.028} sizeAttenuation transparent opacity={0.9} />
        </points>
      </group>
      <Orbit radius={1.45} tilt={[0.35, 0, -0.25]} speed={0.6} color={palette.rose} still={still} />
      <Orbit radius={1.7} tilt={[-0.25, 0, 0.4]} speed={-0.4} color={palette.lotlCoral} still={still} />
    </group>
  );
}

function Platform() {
  return (
    <group position={[0, -0.85, 0]}>
      <mesh>
        <cylinderGeometry args={[1.35, 1.5, 0.22, 64]} />
        <meshStandardMaterial color="#FBE3EB" roughness={0.6} />
      </mesh>
      {/* a glowing rim on top of the platform */}
      <mesh position={[0, 0.115, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.2, 0.02, 8, 96]} />
        <meshBasicMaterial color={palette.lotlCoral} />
      </mesh>
      <mesh position={[0, -0.2, 0]}>
        <cylinderGeometry args={[1.55, 1.6, 0.18, 64]} />
        <meshStandardMaterial color="#F7CBD8" roughness={0.7} />
      </mesh>
    </group>
  );
}

export default function Hero3DScene() {
  const drag = useRef<Drag>({ active: false, x: 0, y: 0, dx: 0, dy: 0 });
  return (
    <Canvas
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, cursor: "grab", touchAction: "pan-y" }}
      onPointerDown={(e) => {
        drag.current = { ...drag.current, active: true, x: e.clientX, y: e.clientY };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.active) return;
        d.dx += e.clientX - d.x;
        d.dy += e.clientY - d.y;
        d.x = e.clientX;
        d.y = e.clientY;
      }}
      onPointerUp={() => {
        drag.current.active = false;
      }}
      onPointerLeave={() => {
        drag.current.active = false;
      }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      camera={{ position: [0, 0.3, 5.6], fov: 38 }}
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <pointLight position={[-3, 1, 2]} intensity={18} color={palette.lotlCoral} />
      <pointLight position={[2.5, -1, 2]} intensity={10} color={palette.turquoiseLight} />
      <Globe drag={drag} />
      <Platform />
    </Canvas>
  );
}
