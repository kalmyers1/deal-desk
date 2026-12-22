/** Unit tests for engine behaviour the golden cases do not reach: edge cases and refusals. */
import { describe, expect, it } from "vitest";
import {
  allocateCents,
  annualizeIrr,
  balanceAfterPayments,
  buildLoanSchedule,
  days30_360,
  equityMultiple,
  irr,
  irrValue,
  levelPayment,
  npv,
  parseDate,
  projectLease,
  roundCents,
  roundTo,
  sizeLoan,
  toCents,
  yearFraction,
} from "../src/engine";

describe("money", () => {
  it("rounds half away from zero, including awkward decimals", () => {
    expect(roundCents(1.005)).toBe(1.01);
    expect(roundCents(-1.005)).toBe(-1.01);
    expect(roundCents(2.675)).toBe(2.68);
    expect(roundTo(1234.5, 0)).toBe(1235);
    expect(toCents(59955.0525)).toBe(5995505);
  });

  it("splits cents so the parts always add up", () => {
    expect(allocateCents(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateCents(1_000_001, [0.9, 0.1])).toEqual([900001, 100000]);
    expect(allocateCents(5, [0, 1])).toEqual([0, 5]);
    expect(() => allocateCents(5, [0, 0])).toThrow();
  });
});

describe("IRR", () => {
  it("says so when there is no IRR", () => {
    expect(irr([100, 200]).kind).toBe("none");
    expect(irr([-100, -200]).kind).toBe("none");
    expect(irr([0, 0, 0]).kind).toBe("none");
    expect(() => irrValue(irr([-100, -200]))).toThrow(/No IRR/);
  });

  it("says so when there is more than one IRR", () => {
    // -100, +230, -132 has two rates: 10% and 20%.
    const result = irr([-100, 230, -132]);
    expect(result.kind).toBe("multiple");
    if (result.kind === "multiple") {
      expect(result.rates).toHaveLength(2);
      expect(result.rates[0]).toBeCloseTo(0.1, 8);
      expect(result.rates[1]).toBeCloseTo(0.2, 8);
    }
    expect(() => irrValue(result)).toThrow(/More than one IRR/);
  });

  it("finds one IRR among several sign changes when only one exists", () => {
    // Invest, receive, reinvest a little, receive: sign changes three times but there is one rate.
    const result = irr([-1000, 300, -50, 1200]);
    expect(result.kind).toBe("unique");
    expect(npv(irrValue(result), [-1000, 300, -50, 1200])).toBeCloseTo(0, 6);
  });

  it("handles a total loss, a deep loss and a very high return", () => {
    expect(irrValue(irr([-100, 50]))).toBeCloseTo(-0.5, 10);
    expect(irrValue(irr([-100, 1000]))).toBeCloseTo(9, 8);
    expect(irrValue(irr([-100, 100]))).toBeCloseTo(0, 10);
  });

  it("solves long monthly series without overflow", () => {
    const flows = [-1_000_000, ...new Array<number>(359).fill(5_995.51), 5_995.51];
    expect(irrValue(irr(flows)) * 12).toBeCloseTo(0.06, 6);
  });

  it("annualizes and reports multiples", () => {
    expect(irrValue(annualizeIrr({ kind: "unique", rate: 0.01 }, 12))).toBeCloseTo(0.126825, 6);
    expect(equityMultiple([-100, 50, 100])).toBe(1.5);
    expect(equityMultiple([100])).toBeNull();
  });
});

describe("loans", () => {
  it("handles a zero rate and an interest-only loan", () => {
    expect(levelPayment(120_000, 0, 120)).toBe(1000);
    const io = buildLoanSchedule({ principal: 1_000_000, annualRate: 0.06, amortizationMonths: 0, termMonths: 36, interestOnlyMonths: 0, dayCount: "30/360", startDate: null });
    expect(io.balloon).toBe(1_000_000);
    expect(io.periods[35]!.payment).toBeCloseTo(5000, 8);
  });

  it("the schedule agrees with the closed-form balance", () => {
    const schedule = buildLoanSchedule({ principal: 10_000_000, annualRate: 0.06, amortizationMonths: 360, termMonths: 360, interestOnlyMonths: 0, dayCount: "30/360", startDate: null });
    expect(schedule.periods[59]!.endingBalance).toBeCloseTo(balanceAfterPayments(10_000_000, 0.06, 360, 60), 4);
    expect(schedule.balloon).toBe(0);
  });

  it("refuses an actual/360 loan with no start date", () => {
    expect(() => buildLoanSchedule({ principal: 1, annualRate: 0.05, amortizationMonths: 360, termMonths: 12, interestOnlyMonths: 0, dayCount: "actual/360", startDate: null })).toThrow();
  });

  it("counts days on both bases", () => {
    expect(days30_360(parseDate("2027-01-01"), parseDate("2027-02-01"))).toBe(30);
    expect(days30_360(parseDate("2027-01-31"), parseDate("2027-02-28"))).toBe(28);
    expect(days30_360(parseDate("2027-01-30"), parseDate("2027-03-31"))).toBe(60);
    expect(yearFraction("30/360", parseDate("2027-01-01"), parseDate("2028-01-01"))).toBe(1);
    expect(yearFraction("actual/360", parseDate("2027-01-01"), parseDate("2028-01-01"))).toBeCloseTo(365 / 360, 12);
  });
});

describe("loan sizing", () => {
  it("names the binding test in each case", () => {
    const base = { lenderNoi: 1_000_000, value: 16_000_000, maxLtv: 0.65, minDscr: 1.25, sizingRate: 0.0625, amortizationMonths: 360, minDebtYield: 0.09 };
    expect(sizeLoan(base).binding).toBe("LTV");
    expect(sizeLoan({ ...base, value: 20_000_000 }).binding).toBe("DSCR");
    expect(sizeLoan({ ...base, value: 20_000_000, minDebtYield: 0.11 }).binding).toBe("Debt yield");
  });

  it("sizes interest-only debt on the rate alone", () => {
    const result = sizeLoan({ lenderNoi: 1_000_000, value: 1e9, maxLtv: 1, minDscr: 1.25, sizingRate: 0.08, amortizationMonths: 0, minDebtYield: 0.0001 });
    expect(result.dscrLimit).toBeCloseTo(10_000_000, 6);
  });
});

describe("lease model", () => {
  it("pays nothing before a lease starts or after it ends, and prorates a part year", () => {
    const lease = {
      id: "l",
      tenantName: "T",
      sf: 1_000,
      startMonth: 6,
      rent: { baseRentPerSfYear: 12, termMonths: 12, annualEscalation: 0, freeRentMonths: 0 },
      expenses: { kind: "baseYear" as const, stopPerSfYear: 10 },
      percentageRent: null,
      coTenancy: null,
    };
    const projection = projectLease(lease, { months: 24, monthlyRecoverableExpenses: new Array<number>(24).fill(12_000), buildingSf: 10_000 });
    expect(projection.baseRent.slice(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(projection.baseRent[6]).toBe(1000);
    expect(projection.baseRent[18]).toBe(0);
    // Expenses run at $14.40/SF a year against a $10.00 stop: $4.40 x 1,000 SF x half a year in each analysis year.
    expect(projection.recoveries.slice(6, 12).reduce((a, b) => a + b, 0)).toBeCloseTo(2200, 8);
    expect(projection.recoveries.slice(12, 18).reduce((a, b) => a + b, 0)).toBeCloseTo(2200, 8);
  });
});
