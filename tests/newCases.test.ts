/** Cases written during the build (DECISIONS D-009). Each awaits Kal's check of its derivation. */
import { describe, expect, it } from "vitest";
import { newCases } from "../src/engine/selfcheck/newCases";
import { formatValue, runCheck } from "../src/engine/selfcheck/types";

describe("new test cases (awaiting Kal's check)", () => {
  for (const testCase of newCases) {
    describe(`${testCase.id} ${testCase.title}`, () => {
      it("has a written derivation", () => {
        expect(testCase.derivation?.length ?? 0).toBeGreaterThan(40);
      });
      for (const check of testCase.checks) {
        it(check.label, () => {
          const result = runCheck(testCase.id, check);
          const shown = `expected ${formatValue(result.expected, result.format)}, got ${formatValue(result.actual, result.format)}${result.error ? ` (${result.error})` : ""}`;
          expect(result.pass, shown).toBe(true);
        });
      }
    });
  }
});
