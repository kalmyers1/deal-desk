/**
 * Golden tests, SPEC section 17. Written before the engine.
 * Expected values live in src/engine/selfcheck/goldenCases.ts and are never edited to pass.
 */
import { describe, expect, it } from "vitest";
import { goldenCases } from "../src/engine/selfcheck/goldenCases";
import { formatValue, runCheck } from "../src/engine/selfcheck/types";

describe("golden tests (SPEC section 17)", () => {
  it("covers G1 to G14", () => {
    expect(goldenCases.map((c) => c.id)).toEqual(Array.from({ length: 14 }, (_, i) => `G${i + 1}`));
  });

  for (const goldenCase of goldenCases) {
    describe(`${goldenCase.id} ${goldenCase.title}`, () => {
      for (const check of goldenCase.checks) {
        it(check.label, () => {
          const result = runCheck(goldenCase.id, check);
          const shown = `expected ${formatValue(result.expected, result.format)}, got ${formatValue(result.actual, result.format)}${result.error ? ` (${result.error})` : ""}`;
          expect(result.pass, shown).toBe(true);
        });
      }
    });
  }
});
