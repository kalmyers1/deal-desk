/** The underwriting submission: validation that names the field, and the model check that separates modeling errors from judgment. */
import { describe, expect, it } from "vitest";
import { underwrite } from "../src/engine";
import type { UnderwritingInputs } from "../src/engine";
import { act, FIELDS, newSession, validateSubmission, view } from "../src/game";
import { checkModel, engineOutputs } from "../src/game/modelCheck";
import { toUnderwritingInputs } from "../src/game/submission";
import { baseSubmission, withCorrectResults } from "./helpers/play";

const MIX = [
  { name: "1BR" as const, units: 5, averageSf: 646 },
  { name: "2BR" as const, units: 2, averageSf: 897.5 },
];
const inputs = toUnderwritingInputs(baseSubmission(), MIX);
// On the base deal NOI is nearly flat and returns are low, so two mistakes move the results by less than the
// tolerance and are (correctly) not flagged. This variant has growing NOI and a higher return, where they do show.
const growing = toUnderwritingInputs(
  baseSubmission({ purchasePrice: 800_000, loanAmount: 400_000, rentGrowthY2: 0.05, rentGrowthY3: 0.05, rentGrowthY4: 0.05, rentGrowthY5: 0.05, rentGrowthY6: 0.05, expenseGrowth: 0.02 }),
  MIX,
);

function reportedFrom(variant: UnderwritingInputs) {
  const r = underwrite(variant);
  const rate = (x: typeof r.unleveredIrr) => (x.irr.kind === "unique" ? x.irr.rate : NaN);
  return { noiYear1: r.noiByYear[0]!, salePrice: r.deal.sale.grossPrice, unleveredIrr: rate(r.unleveredIrr), leveredIrr: rate(r.leveredIrr), equityMultiple: r.leveredMultiple! };
}

describe("validation", () => {
  it("accepts a complete submission", () => {
    expect(validateSubmission(withCorrectResults(baseSubmission()))).toEqual([]);
  });

  it("names every missing required field, and the cell when it came from Excel", () => {
    const problems = validateSubmission({}, { purchasePrice: "C6" });
    const required = FIELDS.filter((f) => f.required);
    expect(problems).toHaveLength(required.length);
    expect(problems.find((p) => p.key === "purchasePrice")!.cell).toBe("C6");
  });

  it("catches a percentage typed as a whole number, a yearly rent in a monthly cell, text in a number cell, and a bad choice", () => {
    const problems = validateSubmission({ ...baseSubmission(), exitCapRate: 6, marketRent1BR: 15_000, vacancyRate: "six" as unknown as number, timing: "quarterly", holdYears: 2.5 });
    const message = (key: string) => problems.find((p) => p.key === key)?.message ?? "";
    expect(message("exitCapRate")).toMatch(/600\.00%.*hundreds of percent/);
    expect(message("marketRent1BR")).toMatch(/per MONTH/);
    expect(message("vacancyRate")).toMatch(/holds text/);
    expect(message("timing")).toMatch(/annual, monthly/);
    expect(message("holdYears")).toMatch(/whole number/);
  });

  it("never says what the right answer is", () => {
    const problems = validateSubmission({ ...baseSubmission(), vacancyRate: 0.9 });
    expect(problems.map((p) => p.message).join(" ")).not.toMatch(/should be|try|typical|market/i);
  });

  it("no judgment input has a default: an empty form produces an error for every required input", () => {
    expect(FIELDS.every((f) => !("default" in f))).toBe(true);
  });
});

describe("model check", () => {
  it("a correct model passes", () => {
    const check = checkModel(inputs, reportedFrom(inputs));
    expect(check.allWithin).toBe(true);
    expect(check.likelyCauses).toEqual([]);
    expect(check.reportedCount).toBe(5);
  });

  it("tolerances are the spec's: 25 basis points on IRR, 0.02x on the multiple, 1% on NOI", () => {
    const right = reportedFrom(inputs);
    expect(checkModel(inputs, { ...right, unleveredIrr: right.unleveredIrr + 0.0024 }).allWithin).toBe(true);
    expect(checkModel(inputs, { ...right, unleveredIrr: right.unleveredIrr + 0.0026 }).allWithin).toBe(false);
    expect(checkModel(inputs, { ...right, equityMultiple: right.equityMultiple + 0.019 }).allWithin).toBe(true);
    expect(checkModel(inputs, { ...right, equityMultiple: right.equityMultiple + 0.021 }).allWithin).toBe(false);
    expect(checkModel(inputs, { ...right, noiYear1: right.noiYear1 * 1.009 }).allWithin).toBe(true);
    expect(checkModel(inputs, { ...right, noiYear1: right.noiYear1 * 1.011 }).allWithin).toBe(false);
  });

  it("diagnoses missing selling costs", () => {
    const check = checkModel(inputs, reportedFrom({ ...inputs, sellingCostRate: 0 }));
    expect(check.allWithin).toBe(false);
    expect(check.likelyCauses.join(" ")).toMatch(/Selling costs are missing/);
  });

  it("diagnoses closing costs left out", () => {
    const check = checkModel(inputs, reportedFrom({ ...inputs, closingCosts: 0, loan: { ...inputs.loan!, feeRate: 0 } }));
    expect(check.likelyCauses.join(" ")).toMatch(/Closing costs/);
  });

  it("diagnoses the IRR calculated on the other timing", () => {
    const check = checkModel(growing, reportedFrom({ ...growing, timing: "monthly" }));
    expect(check.allWithin).toBe(false);
    expect(check.likelyCauses.join(" ")).toMatch(/other timing/);
  });

  it("diagnoses reserves and capital left out of cash flow", () => {
    const noCapital = { ...inputs, income: { ...inputs.income, reservesPerUnitYear: 0, capitalItems: [] } };
    const check = checkModel(inputs, reportedFrom(noCapital));
    expect(check.likelyCauses.join(" ")).toMatch(/missing from the yearly cash flow/);
  });

  it("diagnoses a sale priced on the final year's NOI instead of the year after", () => {
    const r = underwrite(growing);
    const finalYearNoi = r.noiByYear[growing.holdYears - 1]!;
    const wrongPrice = finalYearNoi / growing.exitCapRate;
    const delta = (wrongPrice - r.deal.sale.grossPrice) * (1 - growing.sellingCostRate);
    const unlevered = [...r.deal.unlevered.flows];
    const levered = [...r.deal.levered.flows];
    unlevered[unlevered.length - 1]! += delta;
    levered[levered.length - 1]! += delta;
    const solve = (flows: number[]) => {
      let lo = -0.9;
      let hi = 1;
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        const npv = flows.reduce((t, f, k) => t + f / (1 + mid) ** k, 0);
        if (npv > 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    };
    const paid = -levered.filter((f) => f < 0).reduce((t, f) => t + f, 0);
    const check = checkModel(growing, { noiYear1: r.noiByYear[0]!, salePrice: wrongPrice, unleveredIrr: solve(unlevered), leveredIrr: solve(levered), equityMultiple: levered.filter((f) => f > 0).reduce((t, f) => t + f, 0) / paid });
    expect(check.allWithin).toBe(false);
    expect(check.likelyCauses.join(" ")).toMatch(/final year's NOI/);
  });

  it("a mistake too small to move the results past tolerance is not flagged", () => {
    expect(checkModel(inputs, reportedFrom({ ...inputs, timing: "monthly" })).allWithin).toBe(true);
  });

  it("does not guess when nothing fits", () => {
    const right = reportedFrom(inputs);
    const check = checkModel(inputs, { ...right, unleveredIrr: 0.31, leveredIrr: 0.55 });
    expect(check.allWithin).toBe(false);
    expect(check.likelyCauses).toEqual([]);
  });

  it("judgment is not its business: a wildly hopeful exit cap passes when the model computes it correctly", () => {
    const hopeful = { ...inputs, exitCapRate: 0.03 };
    expect(checkModel(hopeful, reportedFrom(hopeful)).allWithin).toBe(true);
  });

  it("engine outputs match underwrite()", () => {
    const out = engineOutputs(inputs);
    const r = underwrite(inputs);
    expect(out.noiYear1).toBe(r.noiByYear[0]);
    expect(out.dscrYear1).toBe(r.dscrByYear[0]);
  });
});

describe("in the game", () => {
  const package_ = act(newSession("model"), { type: "signConfidentiality" });

  it("a model that differs from the engine blocks the offer until it is fixed or explained", () => {
    const wrong = { ...withCorrectResults(baseSubmission()), out_unleveredIrr: 0.2 };
    let s = act(package_, { type: "submitUnderwriting", route: "excel", submission: wrong });
    expect(view(s).underwriting[0]!.status).toBe("needs-fix");
    expect(view(s).readyToOffer.ready).toBe(false);
    expect(view(s).committee).toBeNull();
    s = act(s, { type: "explainModelDifference", explanation: "I discount cash flows at the middle of each year, which the engine does not do." });
    expect(view(s).underwriting[0]!.status).toBe("explained");
    expect(view(s).committee).not.toBeNull();
  });

  it("the Excel route needs the player's own results, and the in-game model is locked until the setting is changed", () => {
    expect(() => act(package_, { type: "submitUnderwriting", route: "excel", submission: baseSubmission() })).toThrow(/needs your own results/);
    expect(() => act(package_, { type: "submitUnderwriting", route: "in-game", submission: baseSubmission() })).toThrow(/Excel route/);
    const unlocked = act(package_, { type: "setInGameModel", allowed: true });
    expect(view(unlocked).journal.at(-1)!.text).toMatch(/give up the practice/);
    const s = act(unlocked, { type: "submitUnderwriting", route: "in-game", submission: baseSubmission() });
    expect(view(s).underwriting[0]!.status).toBe("ok");
  });

  it("a later submission makes a new version and leaves the old one untouched", () => {
    let s = act(package_, { type: "submitUnderwriting", route: "excel", submission: withCorrectResults(baseSubmission()) });
    const first = view(s).underwriting[0]!;
    s = act(s, { type: "submitUnderwriting", route: "excel", submission: withCorrectResults(baseSubmission({ purchasePrice: 1_150_000 })) });
    expect(view(s).underwriting).toHaveLength(2);
    expect(view(s).underwriting[0]).toEqual(first);
    expect(view(s).underwriting[1]!.result.deal.sourcesAndUses.uses.purchasePrice).toBe(1_150_000);
  });

  it("the player sees the outputs the spec lists, with timing on every IRR, and both sensitivity tables", () => {
    const s = act(package_, { type: "submitUnderwriting", route: "excel", submission: withCorrectResults(baseSubmission()) });
    const u = view(s).underwriting[0]!;
    expect(u.result.unleveredIrr.timing).toBe("annual");
    expect(u.result.leveredIrr.timing).toBe("annual");
    expect(u.sensitivity.exitCapVsRentGrowth.cells).toHaveLength(5);
    expect(u.sensitivity.priceVsInterestRate!.cells[0]).toHaveLength(5);
    expect(u.result.noiByYear).toHaveLength(6);
  });
});
