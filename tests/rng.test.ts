import { describe, expect, it } from "vitest";
import { createStream, createStreams, restoreStreams, snapshotStreams } from "../src/sim/rng";

const draw = (rng: { next(): number }, count: number) => Array.from({ length: count }, () => rng.next());

describe("seeded randomness", () => {
  it("gives the same numbers for the same seed", () => {
    expect(draw(createStream("seed-1", "market"), 100)).toEqual(draw(createStream("seed-1", "market"), 100));
  });

  it("gives different numbers for different seeds, streams and keys", () => {
    const base = draw(createStream("seed-1", "market"), 20);
    expect(draw(createStream("seed-2", "market"), 20)).not.toEqual(base);
    expect(draw(createStream("seed-1", "tenants"), 20)).not.toEqual(base);
    expect(draw(createStream("seed-1", "market", "office"), 20)).not.toEqual(base);
  });

  it("keeps streams independent: using one does not disturb another", () => {
    const quiet = createStreams("world-42");
    const busy = createStreams("world-42");
    draw(busy.properties, 1000); // e.g. the player triggers a lot of property generation
    draw(busy.characters, 37);
    expect(draw(busy.market, 50)).toEqual(draw(quiet.market, 50));
    expect(draw(busy.tenants, 50)).toEqual(draw(quiet.tenants, 50));
  });

  it("resumes exactly from a saved state", () => {
    const original = createStreams("world-7");
    draw(original.market, 123);
    draw(original.tenants, 5);
    const saved = JSON.parse(JSON.stringify(snapshotStreams(original))); // through a save file
    const restored = restoreStreams(saved);
    for (const name of ["market", "properties", "tenants", "characters"] as const) {
      expect(draw(restored[name], 50)).toEqual(draw(original[name], 50));
    }
  });

  it("stays in range and is roughly uniform", () => {
    const rng = createStream("uniformity", "market");
    const buckets = new Array<number>(10).fill(0);
    const n = 100_000;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const x = rng.next();
      expect(x >= 0 && x < 1).toBe(true);
      sum += x;
      buckets[Math.floor(x * 10)]! += 1;
    }
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.005);
    for (const count of buckets) expect(Math.abs(count / n - 0.1)).toBeLessThan(0.005);
  });

  it("draws whole numbers inclusively and picks from lists", () => {
    const rng = createStream("ints", "characters");
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(rng.int(1, 6));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(["a", "b", "c"]).toContain(rng.pick(["a", "b", "c"]));
    expect(() => rng.pick([])).toThrow();
    expect(() => rng.int(3, 2)).toThrow();
  });
});
