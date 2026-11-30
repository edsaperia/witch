import { describe, expect, it } from "vitest";
import { fightOutline } from "./fightOutline";
import { TUNING } from "./tuning";

describe("the Fight Arena's edge (Ed, 2026-11-30: \"Generate a fractal shape similar to the size and shape we encounter in the game\")", () => {
  it("is the same for the same seed, and another for another", () => {
    const a = fightOutline(123, TUNING, 45), b = fightOutline(123, TUNING, 45), c = fightOutline(124, TUNING, 45);
    expect(Array.from(b.points)).toEqual(Array.from(a.points));
    expect(Array.from(c.points)).not.toEqual(Array.from(a.points));
  });

  it("keeps the fight's room clear round its middle and is an area's size: one closed line, wobbling", () => {
    const A = TUNING.areaSize * TUNING.areaScale;
    for (const seed of [1, 7, 123, 4242, 770614]) {
      const { points } = fightOutline(seed, TUNING, 45);
      let near = Infinity, far = 0, sum = 0;
      for (let i = 0; i < points.length; i += 2) { const r = Math.hypot(points[i], points[i + 1]); near = Math.min(near, r); far = Math.max(far, r); sum += r; }
      expect(near).toBeGreaterThanOrEqual(44); // (she and the pack start inside it)
      expect(sum / (points.length / 2)).toBeGreaterThan(A * 0.3); // (an area's size, not a little ring)
      expect(far).toBeLessThan(A * 1.6); // (all of it inside the sampled square)
      expect(far / near).toBeGreaterThan(1.5); // (irregular, not a circle)
    }
  });
});
