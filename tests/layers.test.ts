/**
 * Runs the layer rules (SPEC section 3) as part of `npm test`, and proves
 * they bite: a screen importing simulation code must be reported.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";

function cruise(): { ok: boolean; output: string } {
  try {
    const output = execFileSync(
      "node",
      ["node_modules/dependency-cruiser/bin/dependency-cruiser.mjs", "src", "--config", ".dependency-cruiser.cjs", "--output-type", "err"],
      { encoding: "utf8", stdio: "pipe" },
    );
    return { ok: true, output };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string };
    return { ok: false, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

const probeDir = "src/ui/__layer_probe__";
const engineProbe = "src/engine/__layer_probe__.ts";

describe("layer rules", () => {
  afterAll(() => {
    rmSync(probeDir, { recursive: true, force: true });
    rmSync(engineProbe, { force: true });
  });

  it("the project as it stands breaks no layer rule", () => {
    const result = cruise();
    expect(result.output).not.toMatch(/error/i);
    expect(result.ok).toBe(true);
  }, 60_000);

  it("a screen that imports truth is caught, even as a type-only import", () => {
    mkdirSync(probeDir, { recursive: true });
    writeFileSync(`${probeDir}/leak.ts`, 'import type { PropertyTruth } from "../../sim/truth";\nexport type Leak = PropertyTruth;\n');
    const result = cruise();
    rmSync(probeDir, { recursive: true, force: true });
    expect(result.ok).toBe(false);
    expect(result.output).toContain("screens-never-see-truth");
  }, 60_000);

  it("an engine file that imports the simulation is caught", () => {
    writeFileSync(engineProbe, 'import { createStream } from "../sim/rng";\nexport const probe = createStream;\n');
    const result = cruise();
    rmSync(engineProbe, { force: true });
    expect(result.ok).toBe(false);
    expect(result.output).toContain("engine-is-pure");
  }, 60_000);
});
