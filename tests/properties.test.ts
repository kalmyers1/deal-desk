/**
 * Property tests (SPEC section 17): rules that must hold for ANY inputs, each
 * checked against hundreds of randomly generated cases. The random cases are
 * seeded, so a failure can be reproduced exactly.
 *
 * "Loading a save and replaying the same actions gives identical results" is
 * the fifth property in the spec. It needs the game layer and is added in Phase 2.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  annualizeRate,
  buildLoanSchedule,
  growingMonthlyNoi,
  irr,
  irrValue,
  npv,
  projectDeal,
  runWaterfall,
  sensitivityTables,
  underwrite,
  valueAtCap,
} from "../src/engine";
import type { DealInputs, UnderwritingInputs } from "../src/engine";
import { underwritingInputsSchema } from "../src/schema";

const settings = { numRuns: 300, seed: 20270101 };
const close = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));

const dealArb = fc.record({
  price: fc.double({ min: 500_000, max: 50_000_000, noNaN: true }),
  capRate: fc.double({ min: 0.04, max: 0.1, noNaN: true }),
  growth: fc.double({ min: -0.03, max: 0.06, noNaN: true }),
  holdYears: fc.integer({ min: 1, max: 10 }),
  exitCap: fc.double({ min: 0.04, max: 0.1, noNaN: true }),
  selling: fc.double({ min: 0, max: 0.05, noNaN: true }),
  closingRate: fc.double({ min: 0, max: 0.04, noNaN: true }),
  ltv: fc.double({ min: 0.2, max: 0.75, noNaN: true }),
  rate: fc.double({ min: 0.02, max: 0.1, noNaN: true }),
  amortYears: fc.constantFrom(0, 20, 25, 30),
  ioMonths: fc.integer({ min: 0, max: 24 }),
  feeRate: fc.double({ min: 0, max: 0.02, noNaN: true }),
  timing: fc.constantFrom("annual" as const, "monthly" as const),
});
type DealCase = typeof dealArb extends fc.Arbitrary<infer T> ? T : never;

function build(c: DealCase, levered: boolean): DealInputs {
  return {
    purchasePrice: c.price,
    closingCosts: c.price * c.closingRate,
    monthlyNoi: growingMonthlyNoi(c.price * c.capRate, c.growth, c.holdYears + 1),
    monthlyCapital: [],
    holdMonths: c.holdYears * 12,
    exitCapRate: c.exitCap,
    sellingCostRate: c.selling,
    timing: c.timing,
    loan: levered
      ? { amount: c.price * c.ltv, annualRate: c.rate, amortizationMonths: c.amortYears * 12, interestOnlyMonths: c.ioMonths, feeRate: c.feeRate, prepaymentCostRate: 0, dayCount: "30/360", startDate: null }
      : null,
  };
}

describe("sources and uses", () => {
  it("sources equal uses at every closing", async () => {
    await fc.assert(
      fc.property(dealArb, fc.boolean(), (c, levered) => {
        const { sources, uses } = projectDeal(build(c, levered)).sourcesAndUses;
        expect(close(sources.total, uses.total, 1e-12)).toBe(true);
        expect(close(sources.loan + sources.equity, uses.purchasePrice + uses.closingCosts + uses.loanFees, 1e-12)).toBe(true);
      }),
      settings,
    );
  });

  it("levered cash flow is unlevered cash flow less debt, period by period", async () => {
    await fc.assert(
      fc.property(dealArb, (c) => {
        const levered = projectDeal(build(c, true));
        const unlevered = projectDeal(build(c, false));
        levered.years.forEach((year, i) => {
          expect(close(year.cashFlowAfterDebt, unlevered.years[i]!.cashFlowBeforeDebt - year.debtService)).toBe(true);
        });
        expect(close(levered.sale.netToEquity, unlevered.sale.netOfSellingCosts - levered.sale.loanPayoff)).toBe(true);
      }),
      settings,
    );
  });
});

describe("waterfall", () => {
  const waterfallArb = fc.record({
    equity: fc.double({ min: 100_000, max: 50_000_000, noNaN: true }),
    lpShare: fc.double({ min: 0, max: 1, noNaN: true }),
    prefRate: fc.double({ min: 0, max: 0.15, noNaN: true }),
    promote: fc.double({ min: 0, max: 0.5, noNaN: true }),
    payouts: fc.array(fc.double({ min: 0, max: 0.6, noNaN: true }), { minLength: 1, maxLength: 120 }),
    laterCall: fc.double({ min: 0, max: 0.3, noNaN: true }),
    periodsPerYear: fc.constantFrom(1, 4, 12),
  });

  it("LP cash plus GP cash equals total distributions, every period", async () => {
    await fc.assert(
      fc.property(waterfallArb, (c) => {
        const contributions = [c.equity, ...c.payouts.map((_, i) => (i === 2 ? c.equity * c.laterCall : 0))];
        const distributions = [0, ...c.payouts.map((p) => p * c.equity)];
        const result = runWaterfall({ contributions, distributions, lpShare: c.lpShare, prefRate: c.prefRate, promoteTiers: [{ promote: c.promote, untilEquityIrr: null }], periodsPerYear: c.periodsPerYear });
        for (const period of result.periods) {
          expect(close(period.lpCash + period.gpCash, period.distribution, 1e-9)).toBe(true);
          expect(close(period.preferredReturnPaid + period.capitalReturned + period.aboveHurdle, period.distribution, 1e-9)).toBe(true);
          expect(period.unreturnedCapital).toBeGreaterThanOrEqual(-1e-6);
          expect(period.unpaidPreferredReturn).toBeGreaterThanOrEqual(-1e-6);
        }
        expect(close(result.lp.received + result.gp.received, distributions.reduce((a, b) => a + b, 0), 1e-9)).toBe(true);
      }),
      settings,
    );
  });

  it("no promote is paid until equity has its preferred return and its capital back", async () => {
    await fc.assert(
      fc.property(waterfallArb, (c) => {
        const contributions = [c.equity, ...c.payouts.map(() => 0)];
        const distributions = [0, ...c.payouts.map((p) => p * c.equity)];
        const result = runWaterfall({ contributions, distributions, lpShare: c.lpShare, prefRate: c.prefRate, promoteTiers: [{ promote: c.promote, untilEquityIrr: null }], periodsPerYear: c.periodsPerYear });
        for (const period of result.periods) {
          if (period.promote > 1e-9) {
            expect(period.unreturnedCapital).toBeLessThan(1e-6);
            expect(period.unpaidPreferredReturn).toBeLessThan(1e-6);
          }
        }
      }),
      settings,
    );
  });

  it("when the hurdle is cleared in one payment, pref plus capital is exactly the preferred-rate IRR", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.02, max: 0.15, noNaN: true }), fc.integer({ min: 2, max: 120 }), fc.constantFrom(1, 12), (prefRate, periods, periodsPerYear) => {
        const contributions = [1_000_000, ...new Array<number>(periods).fill(0)];
        const distributions = [...new Array<number>(periods).fill(0), 2 * 1_000_000 * (1 + prefRate) ** (periods / periodsPerYear)];
        const result = runWaterfall({ contributions, distributions, lpShare: 0.9, prefRate, promoteTiers: [{ promote: 0.2, untilEquityIrr: null }], periodsPerYear });
        const hurdleFlows = result.periods.map((p) => p.preferredReturnPaid + p.capitalReturned - p.contribution);
        expect(close(annualizeRate(irrValue(irr(hurdleFlows)), periodsPerYear), prefRate, 1e-8)).toBe(true);
      }),
      { ...settings, numRuns: 100 },
    );
  });

  it("a second promote tier starts exactly when equity has earned the first tier's IRR", () => {
    const contributions = [10_000_000, 0, 0, 0, 0, 0];
    const distributions = [0, 500_000, 600_000, 700_000, 800_000, 30_000_000];
    const result = runWaterfall({
      contributions,
      distributions,
      lpShare: 0.9,
      prefRate: 0.08,
      promoteTiers: [
        { promote: 0.2, untilEquityIrr: 0.15 },
        { promote: 0.4, untilEquityIrr: null },
      ],
      periodsPerYear: 1,
    });
    // Rebuild the split from the engine's own totals: tier 1 cash is whatever makes equity's IRR exactly 15%.
    const last = result.periods[5]!;
    const equityBefore = result.periods.slice(0, 5).map((p) => p.toEquity - p.contribution);
    const equityAt15 = [...equityBefore, 0];
    let low = 0;
    let high = 30_000_000;
    for (let i = 0; i < 200; i++) {
      const mid = (low + high) / 2;
      equityAt15[5] = mid;
      if (npv(0.15, equityAt15) < 0) low = mid;
      else high = mid;
    }
    const equityNeededFor15 = (low + high) / 2;
    const tierOneCash = (equityNeededFor15 - last.preferredReturnPaid - last.capitalReturned) / 0.8;
    const tierTwoCash = last.aboveHurdle - tierOneCash;
    expect(last.promote).toBeCloseTo(tierOneCash * 0.2 + tierTwoCash * 0.4, 4);
    expect(last.lpCash + last.gpCash).toBeCloseTo(30_000_000, 6);
  });
});

describe("loans", () => {
  const loanArb = fc.record({
    principal: fc.double({ min: 50_000, max: 100_000_000, noNaN: true }),
    rate: fc.double({ min: 0, max: 0.15, noNaN: true }),
    amortYears: fc.integer({ min: 5, max: 40 }),
    io: fc.integer({ min: 0, max: 36 }),
  });

  it("the balance never goes below zero or rises, and reaches zero at full amortization", async () => {
    await fc.assert(
      fc.property(loanArb, (c) => {
        const amortizationMonths = c.amortYears * 12;
        const schedule = buildLoanSchedule({ principal: c.principal, annualRate: c.rate, amortizationMonths, termMonths: amortizationMonths + c.io, interestOnlyMonths: c.io, dayCount: "30/360", startDate: null });
        let previous = c.principal;
        for (const period of schedule.periods) {
          expect(period.endingBalance).toBeGreaterThanOrEqual(0);
          expect(period.endingBalance).toBeLessThanOrEqual(previous + 1e-6);
          expect(close(period.payment, period.interest + period.principal, 1e-12)).toBe(true);
          previous = period.endingBalance;
        }
        expect(schedule.balloon).toBeLessThan(0.01);
        expect(close(schedule.periods.reduce((t, p) => t + p.principal, 0), c.principal, 1e-9)).toBe(true);
      }),
      settings,
    );
  });
});

describe("value and returns", () => {
  it("raising the exit cap rate, all else equal, never raises value or IRR", async () => {
    await fc.assert(
      fc.property(dealArb, fc.boolean(), fc.double({ min: 0.0001, max: 0.03, noNaN: true }), (c, levered, bump) => {
        const low = projectDeal(build(c, levered));
        const high = projectDeal({ ...build(c, levered), exitCapRate: c.exitCap + bump });
        expect(high.sale.grossPrice).toBeLessThan(low.sale.grossPrice);
        expect(valueAtCap(1, c.exitCap + bump)).toBeLessThan(valueAtCap(1, c.exitCap));
        const a = levered ? low.levered.irr : low.unlevered.irr;
        const b = levered ? high.levered.irr : high.unlevered.irr;
        if (a.kind === "unique" && b.kind === "unique") expect(b.rate).toBeLessThanOrEqual(a.rate + 1e-9);
      }),
      settings,
    );
  });

  it("positive leverage raises IRR and negative leverage lowers it, when the gap is clear", async () => {
    let positive = 0;
    let negative = 0;
    await fc.assert(
      fc.property(dealArb, (c) => {
        // Interest-only debt with no fees isolates the leverage effect: the loan then costs exactly its rate.
        const inputs: DealInputs = { ...build(c, true), timing: "monthly" };
        const loan = { ...inputs.loan!, amortizationMonths: 0, interestOnlyMonths: 0, feeRate: 0 };
        const unlevered = projectDeal({ ...inputs, loan: null }).unlevered.irr;
        const levered = projectDeal({ ...inputs, loan }).levered.irr;
        if (unlevered.kind !== "unique" || levered.kind !== "unique") return;
        const loanCost = annualizeRate(loan.annualRate / 12, 12);
        if (unlevered.rate > loanCost + 0.005) {
          positive++;
          expect(levered.rate).toBeGreaterThan(unlevered.rate);
        } else if (unlevered.rate < loanCost - 0.005) {
          negative++;
          expect(levered.rate).toBeLessThan(unlevered.rate);
        }
      }),
      settings,
    );
    expect(positive).toBeGreaterThan(20);
    expect(negative).toBeGreaterThan(20);
  });

  it("an IRR, when unique, makes NPV zero", async () => {
    await fc.assert(
      fc.property(dealArb, fc.boolean(), (c, levered) => {
        const result = projectDeal({ ...build(c, levered), timing: "annual" });
        const summary = levered ? result.levered : result.unlevered;
        if (summary.irr.kind === "unique" && summary.irr.rate > -0.99) {
          expect(Math.abs(npv(summary.irr.rate, summary.flows))).toBeLessThan(1e-4 * c.price);
        }
      }),
      settings,
    );
  });

  it("monthly timing returns at least as much as annual timing when the return is positive", async () => {
    await fc.assert(
      fc.property(dealArb, (c) => {
        const annual = projectDeal({ ...build(c, false), timing: "annual" }).unlevered.irr;
        const monthly = projectDeal({ ...build(c, false), timing: "monthly" }).unlevered.irr;
        if (annual.kind === "unique" && monthly.kind === "unique" && annual.rate > 0.001) expect(monthly.rate).toBeGreaterThanOrEqual(annual.rate - 1e-9);
      }),
      settings,
    );
  });
});

describe("underwriting", () => {
  const base: UnderwritingInputs = {
    assetType: "multifamily",
    timing: "annual",
    purchasePrice: 2_000_000,
    closingCosts: 40_000,
    income: {
      unitTypes: [
        { name: "1BR", units: 8, averageSf: 650, marketRentMonthly: 1_250 },
        { name: "2BR", units: 4, averageSf: 900, marketRentMonthly: 1_600 },
      ],
      marketRentGrowth: [0.02, 0.03],
      lossToLeaseRate: [0.04, 0.02],
      vacancyRate: 0.06,
      concessionsRate: 0.01,
      badDebtRate: 0.01,
      otherIncomePerUnitMonth: 40,
      utilityReimbursementPerUnitMonth: 30,
      otherIncomeGrowth: 0.02,
      expenseLines: [
        { name: "Repairs", yearOneAmount: 16_000 },
        { name: "Insurance", yearOneAmount: 10_000 },
        { name: "Utilities", yearOneAmount: 15_000 },
      ],
      expenseGrowth: 0.03,
      propertyTaxByYear: [11_000, 12_100],
      managementFeeRate: 0.06,
      reservesPerUnitYear: 300,
      renovations: [{ unitType: "1BR", units: 4, startMonth: 2, unitsPerMonth: 1, costPerUnit: 9_000, downtimeMonths: 1, monthlyPremium: 120 }],
      capitalItems: [],
    },
    holdYears: 5,
    exitCapRate: 0.06,
    sellingCostRate: 0.03,
    exitTax: { mode: "asProjected" },
    loan: { startDate: null, amount: 1_200_000, annualRate: 0.0675, amortizationYears: 25, interestOnlyMonths: 0, feeRate: 0.01, prepaymentCostRate: 0.01, dayCount: "30/360" },
    equity: { lpShare: 0.9, prefRate: 0.08, promote: 0.2 },
    stabilizedYear: 2,
    reasonsForBuying: "Test",
    whatWouldProveMeWrong: "Test",
  };

  it("the test inputs pass the submission schema, and a missing timing is refused", () => {
    expect(underwritingInputsSchema.safeParse(base).success).toBe(true);
    const withoutTiming: Record<string, unknown> = { ...base };
    delete withoutTiming.timing;
    expect(underwritingInputsSchema.safeParse(withoutTiming).success).toBe(false);
    expect(underwritingInputsSchema.safeParse({ ...base, hint: 1 }).success).toBe(false);
  });

  it("produces every output in SPEC section 10, each IRR labelled with its timing", () => {
    const result = underwrite(base);
    expect(result.noiByYear).toHaveLength(6);
    expect(result.dscrByYear).toHaveLength(5);
    expect(result.unleveredIrr.timing).toBe("annual");
    expect(result.leveredIrr.timing).toBe("annual");
    expect(result.lpIrr?.timing).toBe("annual");
    expect(underwrite({ ...base, timing: "monthly" }).leveredIrr.timing).toBe("monthly");
    for (const value of [result.goingInCapRate, result.stabilizedYieldOnCost, result.debtYield, result.loanToPurchasePrice, result.yearOneCashOnCash, result.breakevenOccupancy]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(result.breakevenOccupancy).toBeGreaterThan(0.3);
    expect(result.breakevenOccupancy).toBeLessThan(1.2);
    const { sources, uses } = result.deal.sourcesAndUses;
    expect(sources.total).toBeCloseTo(uses.total, 8);
    expect(uses.loanFees).toBeCloseTo(12_000, 8);
  });

  it("LP plus GP cash equals the deal's levered cash, period by period", () => {
    const result = underwrite(base);
    result.waterfall!.periods.forEach((period, i) => {
      const flow = result.deal.levered.flows[i]!;
      expect(period.lpCash + period.gpCash - period.contribution).toBeCloseTo(flow, 6);
    });
  });

  it("own-cash deals have no waterfall", () => {
    const result = underwrite({ ...base, equity: null });
    expect(result.waterfall).toBeNull();
    expect(result.lpIrr).toBeNull();
  });

  it("a buyer who expects reassessed taxes pays a price consistent with them (D-004)", () => {
    const asProjected = underwrite(base);
    const reassessed = underwrite({ ...base, exitTax: { mode: "reassessedAtSalePrice", taxRate: 0.011, exemptShare: 0.45, assessedShareOfPrice: 1 } });
    const price = reassessed.deal.sale.grossPrice;
    // The tax used is exactly the effective rate times the price it produces...
    expect(reassessed.exit.propertyTaxUsed).toBeCloseTo(price * 0.011 * 0.55, 4);
    // ...and the price is exactly forward NOI, on that tax, at the exit cap.
    expect(price).toBeCloseTo(reassessed.deal.sale.forwardNoi / base.exitCapRate, 4);
    expect(reassessed.exit.propertyTaxUsed).toBeGreaterThan(asProjected.exit.propertyTaxProjected);
    expect(price).toBeLessThan(asProjected.deal.sale.grossPrice);
  });

  it("sensitivity tables rerun the same engine and move the right way", () => {
    const { exitCapVsRentGrowth, priceVsInterestRate } = sensitivityTables(base);
    const centre = underwrite(base).leveredIrr.irr;
    expect(centre.kind).toBe("unique");
    if (centre.kind === "unique") {
      expect(exitCapVsRentGrowth.cells[2]![2]).toBeCloseTo(centre.rate, 10);
      expect(priceVsInterestRate!.cells[2]![2]).toBeCloseTo(centre.rate, 10);
    }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) expect(exitCapVsRentGrowth.cells[r + 1]![c]!).toBeLessThan(exitCapVsRentGrowth.cells[r]![c]!);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) expect(exitCapVsRentGrowth.cells[r]![c + 1]!).toBeGreaterThan(exitCapVsRentGrowth.cells[r]![c]!);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) expect(priceVsInterestRate!.cells[r + 1]![c]!).toBeLessThan(priceVsInterestRate!.cells[r]![c]!);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) expect(priceVsInterestRate!.cells[r]![c + 1]!).toBeLessThan(priceVsInterestRate!.cells[r]![c]!);
    expect(exitCapVsRentGrowth.timing).toBe("annual");
    expect(sensitivityTables({ ...base, loan: null }).priceVsInterestRate).toBeNull();
  });
});
