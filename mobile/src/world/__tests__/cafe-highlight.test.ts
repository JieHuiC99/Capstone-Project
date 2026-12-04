import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "three";

import { setGlow, tappableRoot } from "@/world/cafe/highlight";

function chair(material: MeshStandardMaterial) {
  const g = new Group();
  g.userData.word = "chair";
  g.add(new Mesh(new BoxGeometry(), material));
  return g;
}

describe("café highlight", () => {
  test("a glowing object gets glowing copies and its own materials back afterwards", () => {
    const shared = new MeshStandardMaterial({ color: "#884422" });
    const a = chair(shared);
    const b = chair(shared);
    const mesh = a.children[0] as Mesh;

    setGlow(a, "strong");
    expect(mesh.material).not.toBe(shared);
    expect((mesh.material as MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);
    expect((b.children[0] as Mesh).material).toBe(shared); // the other chair stays as it was
    expect(shared.emissiveIntensity).toBe(1);
    expect(shared.emissive.getHex()).toBe(0);

    setGlow(a, "soft");
    setGlow(a, "off");
    expect(mesh.material).toBe(shared);
  });

  test("flat-colour materials are left alone", () => {
    const flat = new MeshBasicMaterial();
    const g = new Group();
    g.add(new Mesh(new BoxGeometry(), flat));
    setGlow(g, "strong");
    expect((g.children[0] as Mesh).material).toBe(flat);
  });

  test("tappableRoot finds the nearest object that teaches a word or is an NPC", () => {
    const cup = new Group();
    cup.userData.word = "cup";
    const spoon = new Group();
    spoon.userData.word = "spoon";
    const handle = new Mesh(new BoxGeometry());
    cup.add(spoon);
    spoon.add(handle);
    expect(tappableRoot(handle)).toBe(spoon);
    expect(tappableRoot(new Mesh(new BoxGeometry()))).toBeNull();
  });
});
