/**
 * The six convention changes Kal approved on December 22, 2026 (DECISIONS D-024),
 * each on a case small enough to check by hand. The arithmetic is in the comments.
 *
 * Base case: 10 units at $1,000 a month, so gross potential rent is $120,000.
 * Loss to lease 5%, vacancy 5%, bad debt 1%, no concessions, no other income.
 * Expenses $30,000 plus $6,000 of tax, no management fee, reserves $300 a unit.
 * Price $1,000,000, no closing costs. Loan $500,000, interest-only at 6%, no fee.
 */
import { describe, expect, it } from "vitest";
import { makeDate, sensitivityTables, underwrite } from "../src/engine";
import type { UnderwritingInputs } from "../src/engine";

const base: UnderwritingInputs = {
  assetType: "multifamily",
  timing: "annual",
  purchasePrice: 1_000_000,
  closingCosts: 0,
  income: {
    unitTypes: [{ name: "1BR", units: 10, averageSf: 600, marketRentMonthly: 1_000 }],
    marketRentGrowth: 0,
    lossToLeaseRate: 0.05,
    vacancyRate: 0.05,
    concessionsRate: 0,
    badDebtRate: 0.01,
    otherIncomePerUnitMonth: 0,
    utilityReimbursementPerUnitMonth: 0,
    otherIncomeGrowth: 0,
    expenseLines: [{ name: "All", yearOneAmount: 30_000 }],
    expenseGrowth: 0,
    propertyTaxByYear: 6_000,
    managementFeeRate: 0,
    reservesPerUnitYear: 300,
    renovations: [],
    capitalItems: [],
  },
  holdYears: 3,
  exitCapRate: 0.07,
  sellingCostRate: 0,
  exitTax: { mode: "asProjected" },
  loan: { amount: 500_000, annualRate: 0.06, amortizationYears: 0, interestOnlyMonths: 0, feeRate: 0, prepaymentCostRate: 0, dayCount: "30/360", startDate: null },
  equity: null,
  stabilizedYear: 1,
  reasonsForBuying: "Test",
  whatWouldProveMeWrong: "Test",
};

// Two units emptied for 3 months from month 0, at $10,000 each, with no rent premium.
const renovated: UnderwritingInputs = {
  ...base,
  income: { ...base.income, renovations: [{ unitType: "1BR", units: 2, startMonth: 0, unitsPerMonth: 2, costPerUnit: 10_000, downtimeMonths: 3, monthlyPremium: 0 }] },
};

describe("approved convention changes (D-024)", () => {
  it("base case NOI: 120,000 - 6,000 - 6,000 - 1,200 - 36,000 = 70,800", () => {
    expect(underwrite(base).noiByYear[0]).toBeCloseTo(70_800, 6);
  });

  it("1. underwriting accepts an actual/360 loan with an assumed closing date", () => {
    const loan = { ...base.loan!, dayCount: "actual/360" as const };
    expect(() => underwrite({ ...base, loan })).toThrow(/assumed closing date/);
    const r = underwrite({ ...base, loan: { ...loan, startDate: makeDate(2027, 1, 1) } });
    // 2027 has 365 days: 500,000 x 6% x 365 / 360 = 30,416.67 of interest, against 30,000 on 30/360.
    expect(r.deal.years[0]!.debtService).toBeCloseTo(30_416.67, 2);
    expect(underwrite(base).deal.years[0]!.debtService).toBeCloseTo(30_000, 6);
  });

  it("2. cash-on-cash is before renovation capital, on equity plus the renovation budget", () => {
    // No renovation: (70,800 - 3,000 - 30,000) / 500,000 = 7.56%, and both versions agree.
    const plain = underwrite(base);
    expect(plain.yearOneCashOnCash).toBeCloseTo(0.0756, 10);
    expect(plain.yearOneCashOnCashAfterCapital).toBeCloseTo(0.0756, 10);
    // Renovation: NOI 65,160 (see 4). (65,160 - 3,000 - 30,000) / (500,000 + 20,000) = 6.1846%.
    // After all capital: (32,160 - 20,000) / 500,000 = 2.432%.
    const r = underwrite(renovated);
    expect(r.yearOneCashOnCash).toBeCloseTo(32_160 / 520_000, 10);
    expect(r.yearOneCashOnCashAfterCapital).toBeCloseTo(0.02432, 10);
  });

  it("3. breakeven occupancy divides by rent net of loss to lease", () => {
    // (36,000 + 30,000) / (120,000 - 6,000) = 57.89%. The old divisor of 120,000 gave 55.0%.
    expect(underwrite(base).breakevenOccupancy).toBeCloseTo(66_000 / 114_000, 10);
  });

  it("4. vacancy and bad debt are not charged on units emptied for renovation", () => {
    // Downtime 2 x 1,000 x 3 = 6,000. Vacancy 5% x 114,000 = 5,700. Bad debt 1% x 114,000 = 1,140.
    // Income 120,000 - 6,000 loss to lease - 5,700 - 6,000 - 1,140 = 101,160. NOI 65,160.
    const year = underwrite(renovated).incomeByYear[0]!;
    expect(year.renovationDowntime).toBeCloseTo(6_000, 6);
    expect(year.vacancy).toBeCloseTo(5_700, 6);
    expect(year.badDebt).toBeCloseTo(1_140, 6);
    expect(year.noi).toBeCloseTo(65_160, 6);
  });

  it("5. the price against rate table cuts the loan where the coverage test fails, and says what it holds", () => {
    // Loan 800,000 (80% of price). NOI after reserves 67,800. At 1.25x, interest-only: largest loan = 54,240 / rate.
    // At 6%: 904,000, so 800,000 stands. At 7%: 774,857, so the loan is cut.
    const inputs = { ...base, loan: { ...base.loan!, amount: 800_000 } };
    const table = sensitivityTables(inputs, { minDscr: 1.25 }).priceVsInterestRate!;
    expect(table.columns[2]).toBeCloseTo(0.06, 12);
    expect(table.loanLimited![2]![2]).toBe(false);
    expect(table.loanLimited![2]![4]).toBe(true);
    const cut = underwrite({ ...inputs, loan: { ...inputs.loan, amount: 54_240 / 0.07, annualRate: 0.07 } });
    expect(table.cells[2]![4]).toBeCloseTo(cut.leveredIrr.irr.kind === "unique" ? cut.leveredIrr.irr.rate : NaN, 10);
    expect(table.note).toMatch(/Property tax and closing costs are held/);
    // Without a lender test nothing is cut, and the table says so.
    const plain = sensitivityTables(inputs).priceVsInterestRate!;
    expect(plain.loanLimited).toBeNull();
    expect(plain.note).toMatch(/No lender coverage test/);
  });

  it("6. DSCR and debt yield are given before and after reserves", () => {
    const r = underwrite(base);
    expect(r.dscrByYear[0]).toBeCloseTo(70_800 / 30_000, 10); // 2.36x
    expect(r.dscrAfterReservesByYear[0]).toBeCloseTo(67_800 / 30_000, 10); // 2.26x
    expect(r.debtYield).toBeCloseTo(0.1416, 10);
    expect(r.debtYieldAfterReserves).toBeCloseTo(0.1356, 10);
  });
});
