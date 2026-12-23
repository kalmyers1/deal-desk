/** The generated neighborhood is scenery, but it must be repeatable and must leave the listed building standing clear. */
import { describe, expect, it } from "vitest";
import { buildLayout } from "../src/ui/scene/layout";

describe("the generated neighborhood", () => {
  it("is the same every time for the same seed", () => {
    expect(buildLayout(7)).toEqual(buildLayout(7));
    expect(buildLayout(7).lots).not.toEqual(buildLayout(8).lots);
  });

  it("keeps every other building off the listed building's plot", () => {
    for (const seed of [1, 2, 3, 20270101]) {
      const layout = buildLayout(seed);
      const s = layout.subject;
      for (const lot of layout.lots) {
        const apartX = Math.abs(lot.x - s.x) - (lot.width + s.width) / 2;
        const apartZ = Math.abs(lot.z - s.z) - (lot.depth + s.depth) / 2;
        expect(Math.max(apartX, apartZ), `seed ${seed}`).toBeGreaterThan(0);
      }
    }
  });

  it("puts every building on a block, never in a street", () => {
    const layout = buildLayout(20270101);
    const half = layout.blockSize / 2;
    for (const lot of [...layout.lots, layout.subject]) {
      const onABlock = layout.blocks.some((b) => Math.abs(lot.x - b.x) + lot.width / 2 <= half && Math.abs(lot.z - b.z) + lot.depth / 2 <= half);
      expect(onABlock).toBe(true);
    }
  });

  it("is big enough to be worth flying around and small enough to draw quickly", () => {
    const layout = buildLayout(20270101);
    expect(layout.lots.length).toBeGreaterThan(100);
    expect(layout.lots.length).toBeLessThan(400);
  });
});
