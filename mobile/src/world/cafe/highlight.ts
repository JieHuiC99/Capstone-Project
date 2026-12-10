import { Color, type Material, type Mesh, type Object3D } from "three";

/**
 * Makes a tappable object glow, so learners can see what they can tap. Models share their
 * materials between copies (every chair uses the same one), so a glowing object's meshes are
 * given glowing copies of their materials and get the originals back afterwards; the other
 * chairs stay as they are.
 *
 * Two strengths: "soft" is the gentle pulse on things near the player (touch screens, which
 * have no hover), "strong" is the hovered or just-tapped object.
 */

export type Glow = "off" | "soft" | "strong";

const GLOW_COLOUR = new Color("#FFC94D");
const STRONG = 0.4;
const SOFT_MAX = 0.22;

const strongCopies = new WeakMap<Material, Material>();
const softCopies = new WeakMap<Material, Material>();
/** Every soft copy made, so the pulse can set their brightness together each frame. */
const softMaterials = new Set<Material & { emissiveIntensity: number }>();

type Emissive = Material & { emissive: Color; emissiveIntensity: number };

function canGlow(material: Material): material is Emissive {
  return (material as Partial<Emissive>).emissive instanceof Color;
}

function glowing(material: Material, glow: Exclude<Glow, "off">): Material {
  if (!canGlow(material)) return material; // flat colours (chalk on the menu) stay as they are
  const cache = glow === "strong" ? strongCopies : softCopies;
  let copy = cache.get(material) as Emissive | undefined;
  if (!copy) {
    copy = material.clone() as Emissive;
    copy.emissive = GLOW_COLOUR.clone();
    copy.emissiveIntensity = glow === "strong" ? STRONG : SOFT_MAX;
    cache.set(material, copy);
    if (glow === "soft") softMaterials.add(copy);
  }
  return copy;
}

function isMesh(o: Object3D): o is Mesh {
  return (o as Mesh).isMesh === true;
}

/** Sets how an object glows. Calling it again with the same strength does nothing. */
export function setGlow(root: Object3D, glow: Glow) {
  if (root.userData.glow === glow || (!root.userData.glow && glow === "off")) return;
  root.userData.glow = glow;
  root.traverse((o) => {
    if (!isMesh(o)) return;
    const original: Material | Material[] = o.userData.baseMaterial ?? o.material;
    if (glow === "off") {
      o.material = original;
      delete o.userData.baseMaterial;
      return;
    }
    o.userData.baseMaterial = original;
    o.material = Array.isArray(original) ? original.map((m) => glowing(m, glow)) : glowing(original, glow);
  });
}

/** Brightens and dims the soft glow together; `t` in seconds. */
export function pulseSoftGlow(t: number) {
  const level = SOFT_MAX * (0.5 + 0.5 * Math.sin(t * 3));
  for (const m of softMaterials) m.emissiveIntensity = level;
}

/**
 * The nearest ancestor (or the object itself) that is tappable: it teaches a word, is an NPC,
 * or is a door to another place (the street's café door).
 */
export function tappableRoot(object: Object3D | null): Object3D | null {
  for (let o = object; o; o = o.parent) {
    if (o.userData.word || o.userData.npc || o.userData.door) return o;
  }
  return null;
}
