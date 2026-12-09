// Phase 1.2: the Home globe keeps turning under reduced motion, more slowly, and stops only
// while the learner drags it.
jest.mock("@react-three/fiber", () => ({ Canvas: () => null, useFrame: jest.fn(), useThree: jest.fn() }));

import { autoSpin, SPIN, SPIN_REDUCED } from "../hero-3d-scene";

describe("globe auto-rotation", () => {
  test("turns continuously with normal motion", () => {
    expect(autoSpin(0.016, false, false)).toBeCloseTo(0.016 * SPIN);
  });

  test("still turns under reduced motion, at a lower speed", () => {
    const reduced = autoSpin(0.016, false, true);
    expect(reduced).toBeGreaterThan(0);
    expect(reduced).toBeLessThan(autoSpin(0.016, false, false));
    expect(reduced).toBeCloseTo(0.016 * SPIN_REDUCED);
  });

  test("pauses only while dragged, then resumes", () => {
    expect(autoSpin(0.016, true, false)).toBe(0);
    expect(autoSpin(0.016, true, true)).toBe(0);
    expect(autoSpin(0.016, false, true)).toBeGreaterThan(0);
  });

  test("a long gap (background tab) does not jump the globe", () => {
    expect(autoSpin(5, false, false)).toBeCloseTo(0.1 * SPIN);
  });
});
