/**
 * Test cases written during the build, for things SPEC section 17 has no
 * expected value for (DECISIONS D-009).
 *
 * Each expected value was worked out by hand or in a separate calculation
 * that does not use the engine, and each case carries its derivation.
 * THEY AWAIT KAL'S CHECK. Once he has checked one it is locked like a golden
 * test: its expected value is never edited to make a test pass.
 */
import { parseDate } from "../calendarDate";
import { growingMonthlyNoi, projectDeal } from "../deal";
import type { DealInputs } from "../deal";
import { annualizeRate, irr, irrValue } from "../irr";
import { cappedRecoveries } from "../lease";
import { projectLease } from "../leaseModel";
import type { Lease, LeaseContext } from "../leaseModel";
import { buildLoanSchedule } from "../loan";
import { projectMultifamily } from "../multifamily";
import { taxConsistentPrice } from "../valuation";
import { runWaterfall } from "../waterfall";
import type { Check, CheckCase } from "./types";

const usd = (label: string, expected: number, actual: () => number, tolerance = 1): Check => ({ label, expected, actual, tolerance, format: "usd" });
const pct = (label: string, expected: number, actual: () => number, tolerance = 0.0001): Check => ({ label, expected, actual, tolerance, format: "percent3" });

const sumOf = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

// ---- N1: preferred return with monthly distributions -------------------------
const n1 = () =>
  runWaterfall({
    contributions: [10_000_000, ...new Array<number>(60).fill(0)],
    distributions: [0, ...new Array<number>(59).fill(50_000), 15_050_000],
    lpShare: 0.9,
    prefRate: 0.08,
    promoteTiers: [{ promote: 0.2, untilEquityIrr: null }],
    periodsPerYear: 12,
  });

// ---- N4, N5: loans -----------------------------------------------------------
const n4 = () =>
  buildLoanSchedule({ principal: 6_000_000, annualRate: 0.06, amortizationMonths: 360, termMonths: 60, interestOnlyMonths: 24, dayCount: "30/360", startDate: null });
const n5 = () =>
  buildLoanSchedule({ principal: 10_000_000, annualRate: 0.06, amortizationMonths: 360, termMonths: 12, interestOnlyMonths: 0, dayCount: "actual/360", startDate: parseDate("2027-01-01") });

// ---- N6: G3 and G4 on monthly timing -----------------------------------------
const monthlyBase: DealInputs = {
  purchasePrice: 10_000_000,
  closingCosts: 0,
  monthlyNoi: growingMonthlyNoi(600_000, 0.03, 6),
  monthlyCapital: [],
  holdMonths: 60,
  exitCapRate: 0.0625,
  sellingCostRate: 0.02,
  loan: null,
  timing: "monthly",
};
const monthlyLevered: DealInputs = {
  ...monthlyBase,
  loan: { amount: 6_000_000, annualRate: 0.06, amortizationMonths: 360, interestOnlyMonths: 0, feeRate: 0, prepaymentCostRate: 0, dayCount: "30/360", startDate: null },
};

// ---- N7: multifamily income statement ----------------------------------------
const n7 = () =>
  projectMultifamily(
    {
      unitTypes: [{ name: "2BR", units: 10, averageSf: 850, marketRentMonthly: 1_500 }],
      marketRentGrowth: 0.03,
      lossToLeaseRate: 0.02,
      vacancyRate: 0.05,
      concessionsRate: 0.01,
      badDebtRate: 0.01,
      otherIncomePerUnitMonth: 50,
      utilityReimbursementPerUnitMonth: 40,
      otherIncomeGrowth: 0.02,
      expenseLines: [
        { name: "Repairs and maintenance", yearOneAmount: 15_000 },
        { name: "Insurance", yearOneAmount: 8_000 },
        { name: "Utilities", yearOneAmount: 14_000 },
        { name: "Administration", yearOneAmount: 8_000 },
      ],
      expenseGrowth: 0.03,
      propertyTaxByYear: [9_000, 9_500],
      managementFeeRate: 0.04,
      reservesPerUnitYear: 300,
      renovations: [],
      capitalItems: [],
    },
    24,
  );

// ---- N9, N10: lease model ----------------------------------------------------
const yearContext = (extra: Partial<LeaseContext> = {}): LeaseContext => ({
  months: 12,
  monthlyRecoverableExpenses: new Array<number>(12).fill(10_000),
  buildingSf: 40_000,
  ...extra,
});
const retailLease = (overrides: Partial<Lease> = {}): Lease => ({
  id: "lease-1",
  tenantName: "Test tenant",
  sf: 10_000,
  startMonth: 0,
  rent: { baseRentPerSfYear: 20, termMonths: 60, annualEscalation: 0, freeRentMonths: 0 },
  expenses: { kind: "gross" },
  percentageRent: null,
  coTenancy: null,
  ...overrides,
});
const firstHalfFailed = [true, true, true, true, true, true, false, false, false, false, false, false];
const evenSales = new Array<number>(12).fill(5_000_000 / 12);

export const newCases: readonly CheckCase[] = [
  {
    id: "N1",
    title: "Preferred return with monthly distributions (D-003)",
    origin: "new",
    inputs:
      "Equity $10,000,000, 90% LP and 10% GP. 8% preferred return, accruing monthly at 1.08^(1/12) - 1. $50,000 distributed in each of months 1 to 59. Month 60: $15,050,000. 20% promote.",
    derivation: [
      "Monthly rate i = 1.08^(1/12) - 1 = 0.6434030%.",
      "The first month's preferred return is $10,000,000 x i = $64,340, more than the $50,000 paid, so every $50,000 goes to preferred return and capital stays at $10,000,000.",
      "Capital plus unpaid pref after n months = 10,000,000 x (1+i)^n - 50,000 x ((1+i)^n - 1) / i.",
      "After month 59: $11,025,112.35, so unpaid pref is $1,025,112.35.",
      "Month 60 before paying: $11,025,112.35 x (1+i) = $11,096,048.25, so pref due is $1,096,048.25.",
      "(Check with the closed form at n = 60, where (1+i)^60 = 1.08^5 = 1.4693281: 14,693,280.77 - 3,647,232.52 + 50,000 = 11,096,048.25.)",
      "Month 60 cash $15,050,000: pref $1,096,048.25, capital $10,000,000, remaining $3,953,951.75.",
      "Promote 20% x 3,953,951.75 = $790,790.35.",
      "Paid to equity in month 60 = 15,050,000 - 790,790.35 = $14,259,209.65. LP gets 90% = $12,833,288.68. GP gets 10% + promote = $2,216,711.32.",
      "Cross-check: equity that received only pref and capital (-10,000,000; 50,000 x 59; 11,096,048.25) earns exactly an 8.000% annualized IRR.",
    ].join("\n"),
    checks: [
      usd("Unpaid preferred return after month 59", 1_025_112.35, () => n1().periods[59]!.unpaidPreferredReturn),
      usd("Month 60 preferred return paid", 1_096_048.25, () => n1().periods[60]!.preferredReturnPaid),
      usd("Month 60 capital returned", 10_000_000, () => n1().periods[60]!.capitalReturned),
      usd("Month 60 remaining cash", 3_953_951.75, () => n1().periods[60]!.aboveHurdle),
      usd("Month 60 promote", 790_790.35, () => n1().periods[60]!.promote),
      usd("LP month 60 cash", 12_833_288.68, () => n1().periods[60]!.lpCash),
      usd("GP month 60 cash", 2_216_711.32, () => n1().periods[60]!.gpCash),
      pct("IRR of pref and capital alone, annualized (must be 8%)", 0.08, () => {
        const w = n1();
        const flows = w.periods.map((p) => p.preferredReturnPaid + p.capitalReturned - p.contribution);
        return annualizeRate(irrValue(irr(flows)), 12);
      }),
      pct("LP IRR, monthly timing", 0.12859, () => irrValue(n1().lp.irr)),
      pct("GP IRR, monthly timing", 0.22187, () => irrValue(n1().gp.irr)),
    ],
  },
  {
    id: "N2",
    title: "Worked trap, price and tax solved together: apartments (D-004)",
    origin: "new",
    inputs:
      "The SPEC section 9 trap as an apartment property. Illustrative tax rate 1.10% with the 45% residential exemption, so tax is 0.605% of value. Cap rate 6.00%. The $57,000 management fee stays fixed.",
    derivation: [
      "Tax at a $20,000,000 assessment = 20,000,000 x 0.605% = $121,000.",
      "The broker's NOI understated tax by $90,000, so it carried $31,000 of tax.",
      "NOI before any property tax = 1,200,000 - 57,000 + 31,000 = $1,174,000.",
      "Price P must satisfy P x 6.00% = 1,174,000 - P x 0.605%, so P = 1,174,000 / 0.06605 = $17,774,413.",
      "Tax at that price = $107,535. NOI = $1,066,465, which is 6.00% of the price.",
      "It is $224,413 above the $17,550,000 that holds taxes at the $20,000,000 assessment.",
    ].join("\n"),
    checks: [
      usd("Tax-consistent price", 17_774_413, () => taxConsistentPrice({ noiBeforePropertyTax: 1_174_000, capRate: 0.06, taxRate: 0.011, exemptShare: 0.45 }).price),
      usd("Property tax at that price", 107_535, () => taxConsistentPrice({ noiBeforePropertyTax: 1_174_000, capRate: 0.06, taxRate: 0.011, exemptShare: 0.45 }).propertyTax),
      usd("NOI at that price", 1_066_465, () => taxConsistentPrice({ noiBeforePropertyTax: 1_174_000, capRate: 0.06, taxRate: 0.011, exemptShare: 0.45 }).noi),
    ],
  },
  {
    id: "N3",
    title: "Worked trap, price and tax solved together: commercial (D-004)",
    origin: "new",
    inputs: "The same trap as an office, industrial or retail property: illustrative tax rate 1.10% with no exemption. Cap rate 6.00%. Management fee fixed at $57,000.",
    derivation: [
      "Tax at a $20,000,000 assessment = $220,000, so the broker's NOI carried 220,000 - 90,000 = $130,000 of tax.",
      "NOI before any property tax = 1,200,000 - 57,000 + 130,000 = $1,273,000.",
      "P = 1,273,000 / (0.06 + 0.011) = $17,929,577.",
    ].join("\n"),
    checks: [usd("Tax-consistent price", 17_929_577, () => taxConsistentPrice({ noiBeforePropertyTax: 1_273_000, capRate: 0.06, taxRate: 0.011, exemptShare: 0 }).price)],
  },
  {
    id: "N4",
    title: "Loan with an interest-only period",
    origin: "new",
    inputs: "$6,000,000 at 6.00%, 30/360. Interest-only for 24 months, then 30-year amortization. 60-month term.",
    derivation: [
      "Interest-only payment = 6,000,000 x 6% / 12 = $30,000.00.",
      "From month 25 the payment is the level payment on $6,000,000 over 360 months = $35,973.03 (G1's payment x 0.6).",
      "At month 60, 36 amortizing payments have been made: balance = $5,765,044.21.",
    ].join("\n"),
    checks: [
      usd("Payment in month 24", 30_000, () => n4().periods[23]!.payment, 0.01),
      usd("Payment in month 25", 35_973.03, () => n4().periods[24]!.payment, 0.01),
      usd("Balance after 60 months", 5_765_044.21, () => n4().balloon),
    ],
  },
  {
    id: "N5",
    title: "Loan on an actual/360 basis",
    origin: "new",
    inputs: "$10,000,000 at 6.00%, 30-year amortization, actual/360, starting January 1, 2027. Level payment $59,955.05 as in G1.",
    derivation: [
      "January has 31 days: interest = 10,000,000 x 6% x 31/360 = $51,666.67. Principal = 59,955.05 - 51,666.67 = $8,288.39.",
      "February has 28 days: interest = 9,991,711.61 x 6% x 28/360 = $46,627.99.",
      "After 12 payments the balance is $9,885,622.37, against $9,877,198.83 on 30/360: $8,423.54 less principal repaid in the year.",
      "Interest for the year is $605,083.00, which is 365/360 of the stated rate on the average balance.",
    ].join("\n"),
    checks: [
      usd("Month 1 interest", 51_666.67, () => n5().periods[0]!.interest, 0.01),
      usd("Month 2 interest", 46_627.99, () => n5().periods[1]!.interest, 0.01),
      usd("Balance after 12 payments", 9_885_622.37, () => n5().balloon),
      usd("Interest in the first year", 605_083.0, () => n5().totalInterest),
    ],
  },
  {
    id: "N6",
    title: "G3 and G4 on monthly timing (D-002)",
    origin: "new",
    inputs: "Exactly the G3 and G4 deals, with each year's NOI received in 12 equal monthly amounts and the IRR annualized as (1 + monthly)^12 - 1.",
    derivation: [
      "Same cash, arriving on average 5.5 months earlier each year, so the IRR is higher.",
      "Solved independently of the engine: unlevered 8.116% (7.891% on annual timing), levered 10.633% (10.416% on annual timing).",
      "The other project chat reached the same 8.116% independently.",
    ].join("\n"),
    checks: [
      pct("Unlevered IRR, monthly timing", 0.08116, () => irrValue(projectDeal(monthlyBase).unlevered.irr)),
      pct("Levered IRR, monthly timing", 0.10633, () => irrValue(projectDeal(monthlyLevered).levered.irr)),
    ],
  },
  {
    id: "N7",
    title: "Multifamily income statement, one year",
    origin: "new",
    inputs:
      "10 units at $1,500 a month. Loss to lease 2%, vacancy 5%, concessions 1%, bad debt 1% (each of gross potential rent). Other income $50 and utility reimbursement $40 per unit per month. Operating expenses $45,000, property tax $9,000, management fee 4% of EGI. Reserves $300 per unit. Year 2: rent +3%, other income +2%, expenses +3%, tax $9,500.",
    derivation: [
      "Gross potential rent = 10 x 1,500 x 12 = $180,000.",
      "Deductions = 9% x 180,000 = $16,200. Other income 6,000 + reimbursement 4,800 = $10,800.",
      "EGI = 180,000 - 16,200 + 10,800 = $174,600.",
      "Management fee = 4% x 174,600 = $6,984. Total expenses = 45,000 + 9,000 + 6,984 = $60,984.",
      "NOI = 174,600 - 60,984 = $113,616. Reserves = $3,000.",
      "Year 2: GPR 185,400; deductions 16,686; other 11,016; EGI 179,730; expenses 46,350 + 9,500 + 7,189.20 = 63,039.20; NOI = $116,690.80.",
    ].join("\n"),
    checks: [
      usd("Year 1 effective gross income", 174_600, () => n7().years[0]!.effectiveGrossIncome),
      usd("Year 1 management fee", 6_984, () => n7().years[0]!.managementFee),
      usd("Year 1 NOI", 113_616, () => n7().years[0]!.noi),
      usd("Year 1 reserves", 3_000, () => n7().years[0]!.reserves),
      usd("Year 2 NOI", 116_690.8, () => n7().years[1]!.noi),
    ],
  },
  {
    id: "N8",
    title: "Tenant expense caps",
    origin: "new",
    inputs: "Recoverable expenses of $100,000, $108,000, $110,000 and $125,000 over four years. Increases in the tenant's bill capped at 5% a year.",
    derivation: [
      "Year-over-year cap (each bill at most last year's BILL + 5%): 100,000; min(108,000, 105,000) = 105,000; min(110,000, 110,250) = 110,000; min(125,000, 115,500) = 115,500.",
      "Cumulative cap (each bill at most year 1 grown 5% compounded): 100,000; 105,000; min(110,000, 110,250) = 110,000; min(125,000, 115,762.50) = 115,762.50.",
      "Landlord absorbs the rest: $12,500 in total on the year-over-year method, $12,237.50 on the cumulative method.",
    ].join("\n"),
    checks: [
      usd("Year 4 bill, year-over-year cap", 115_500, () => cappedRecoveries({ actualByYear: [100_000, 108_000, 110_000, 125_000], capRate: 0.05, method: "year-over-year" }).billed[3]!),
      usd("Year 4 bill, cumulative cap", 115_762.5, () => cappedRecoveries({ actualByYear: [100_000, 108_000, 110_000, 125_000], capRate: 0.05, method: "cumulative" }).billed[3]!),
      usd("Total absorbed by landlord, year-over-year", 12_500, () => sumOf(cappedRecoveries({ actualByYear: [100_000, 108_000, 110_000, 125_000], capRate: 0.05, method: "year-over-year" }).leakage)),
      usd("Total absorbed by landlord, cumulative", 12_237.5, () => sumOf(cappedRecoveries({ actualByYear: [100_000, 108_000, 110_000, 125_000], capRate: 0.05, method: "cumulative" }).leakage)),
    ],
  },
  {
    id: "N9",
    title: "The lease model reproduces G7 and G8, and handles NNN",
    origin: "new",
    inputs:
      "One 10,000 SF lease in a 40,000 SF building, run through the general lease model for one year. (a) Base-year stop $10.00/SF with building expenses $10.50/SF. (b) Base rent $200,000, 6% percentage rent, natural breakpoint, sales $5,000,000. (c) NNN, 25% share of $120,000 expenses, 10% administrative fee.",
    derivation: [
      "(a) is G7: (10.50 - 10.00) x 10,000 = $5,000.",
      "(b) is G8: (5,000,000 - 3,333,333) x 6% = $100,000.",
      "(c) 120,000 x 25% x 1.10 = $33,000.",
    ].join("\n"),
    checks: [
      usd("(a) Base-year recovery", 5_000, () =>
        sumOf(projectLease(retailLease({ expenses: { kind: "baseYear", stopPerSfYear: 10 } }), yearContext({ monthlyRecoverableExpenses: new Array<number>(12).fill(35_000) })).recoveries),
      ),
      usd("(b) Percentage rent", 100_000, () =>
        sumOf(projectLease(retailLease({ percentageRent: { rate: 0.06, breakpoint: "natural" } }), yearContext({ monthlySales: evenSales })).percentageRent),
      ),
      usd("(c) NNN recovery", 33_000, () => sumOf(projectLease(retailLease({ expenses: { kind: "nnn", proRataShare: 0.25, adminFeeRate: 0.1, cap: null } }), yearContext()).recoveries)),
    ],
  },
  {
    id: "N10",
    title: "Co-tenancy remedies",
    origin: "new",
    inputs:
      "Retail lease, base rent $200,000 a year, 6% percentage rent with a natural breakpoint, sales $5,000,000 a year spread evenly. The co-tenancy condition has failed for the first 6 months of the year.",
    derivation: [
      "Remedy A, rent reduced to 50% while failed: base rent = 6 x 16,666.67 x 50% + 6 x 16,666.67 = $150,000. Percentage rent is unchanged at $100,000 (G8), because the breakpoint is set by the scheduled rent.",
      "Remedy B, 6% of sales in place of base rent while failed: 6 months x 416,666.67 x 6% = $150,000 in place of base rent, plus 6 normal months of base rent = $100,000. Base rent line = $250,000.",
      "Percentage rent under B applies to the 6 normal months only: sales $2,500,000, breakpoint 100,000 / 6% = $1,666,667, so (2,500,000 - 1,666,667) x 6% = $50,000.",
      "Total under B = $300,000, the same as the $300,000 with no failure. That is specific to these numbers: 6% of sales happens to equal base rent plus percentage rent here.",
    ].join("\n"),
    checks: [
      usd("Remedy A: base rent for the year", 150_000, () =>
        sumOf(
          projectLease(
            retailLease({ percentageRent: { rate: 0.06, breakpoint: "natural" }, coTenancy: { condition: "Anchor open", remedy: { kind: "reducedRent", shareOfBaseRent: 0.5 } } }),
            yearContext({ monthlySales: evenSales, coTenancyFailed: firstHalfFailed }),
          ).baseRent,
        ),
      ),
      usd("Remedy B: base rent line for the year", 250_000, () =>
        sumOf(
          projectLease(
            retailLease({ percentageRent: { rate: 0.06, breakpoint: "natural" }, coTenancy: { condition: "Anchor open", remedy: { kind: "percentageOfSalesOnly", rate: 0.06 } } }),
            yearContext({ monthlySales: evenSales, coTenancyFailed: firstHalfFailed }),
          ).baseRent,
        ),
      ),
      usd("Remedy B: percentage rent for the year", 50_000, () =>
        sumOf(
          projectLease(
            retailLease({ percentageRent: { rate: 0.06, breakpoint: "natural" }, coTenancy: { condition: "Anchor open", remedy: { kind: "percentageOfSalesOnly", rate: 0.06 } } }),
            yearContext({ monthlySales: evenSales, coTenancyFailed: firstHalfFailed }),
          ).percentageRent,
        ),
      ),
    ],
  },
];
