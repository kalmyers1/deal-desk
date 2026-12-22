/**
 * The golden tests from SPEC section 17, G1 to G14.
 *
 * EXPECTED VALUES IN THIS FILE COME FROM THE SPEC AND ARE NEVER EDITED TO
 * MAKE A TEST PASS. If one looks wrong, stop and show the math (SPEC rule 2).
 *
 * Tolerances are the spec's: $1 on dollars, 0.01 percentage points on IRR,
 * $0.01 on G6. Ratios the spec prints to three decimals (DSCR, multiples,
 * cash-on-cash) are held to 0.0005, half a unit in the last printed digit.
 *
 * The same list drives the automated tests, the written report and the
 * self-check on the test page, so all three always show the same thing.
 */
import { constructionInterest, residualLandValue } from "../development";
import { annualizeRate, irr as solve, irrValue } from "../irr";
import { baseYearRecovery, naturalBreakpoint, netEffectiveRent, percentageRent } from "../lease";
import { balanceAfterPayments, levelPayment } from "../loan";
import { growingMonthlyNoi, projectDeal } from "../deal";
import type { DealInputs } from "../deal";
import { refinanceGap, sizeLoan } from "../sizing";
import { capRate, propertyTax, valueAtCap } from "../valuation";
import { runWaterfall } from "../waterfall";
import type { Check, CheckCase } from "./types";

const USD = 1;
const IRR = 0.0001; // 0.01 percentage points
const RATIO = 0.0005;

const usd = (label: string, expected: number, actual: () => number): Check => ({ label, expected, actual, tolerance: USD, format: "usd" });
const pct = (label: string, expected: number, actual: () => number, tolerance = IRR): Check => ({ label, expected, actual, tolerance, format: "percent3" });
const mult = (label: string, expected: number, actual: () => number): Check => ({ label, expected, actual, tolerance: RATIO, format: "multiple3" });
const text = (label: string, expected: string, actual: () => string): Check => ({ label, expected, actual, tolerance: 0, format: "text" });

// ---- G2, G10 ---------------------------------------------------------------
const g2 = () =>
  sizeLoan({
    lenderNoi: 1_000_000,
    value: valueAtCap(1_000_000, 0.06),
    maxLtv: 0.65,
    minDscr: 1.25,
    sizingRate: 0.0625,
    amortizationMonths: 360,
    minDebtYield: 0.09,
  });
const g10 = () =>
  sizeLoan({
    lenderNoi: 1_400_000,
    value: valueAtCap(1_400_000, 0.065),
    maxLtv: 0.6,
    minDscr: 1.3,
    sizingRate: 0.07,
    amortizationMonths: 360,
    minDebtYield: 0.1,
  });

// ---- G3, G4 ----------------------------------------------------------------
const g3Inputs: DealInputs = {
  purchasePrice: 10_000_000,
  closingCosts: 0,
  monthlyNoi: growingMonthlyNoi(600_000, 0.03, 6),
  monthlyCapital: [],
  holdMonths: 60,
  exitCapRate: 0.0625,
  sellingCostRate: 0.02,
  loan: null,
  timing: "annual",
};
const g4Inputs: DealInputs = {
  ...g3Inputs,
  loan: {
    amount: 6_000_000,
    annualRate: 0.06,
    amortizationMonths: 360,
    interestOnlyMonths: 0,
    feeRate: 0,
    prepaymentCostRate: 0,
    dayCount: "30/360",
    startDate: null,
  },
};
const g3 = () => projectDeal(g3Inputs);
const g4 = () => projectDeal(g4Inputs);

// ---- G5 --------------------------------------------------------------------
const g5 = () =>
  runWaterfall({
    contributions: [10_000_000, 0, 0, 0, 0, 0],
    distributions: [0, 500_000, 600_000, 700_000, 800_000, 16_000_000],
    lpShare: 0.9,
    prefRate: 0.08,
    promoteTiers: [{ promote: 0.2, untilEquityIrr: null }],
    periodsPerYear: 1,
  });

// ---- G6 --------------------------------------------------------------------
const g6 = () =>
  netEffectiveRent({
    baseRentPerSfYear: 24,
    termMonths: 60,
    annualEscalation: 0.03,
    freeRentMonths: 6,
    tenantImprovementsPerSf: 40,
    commissionRate: 0.06,
  });

// ---- G11 -------------------------------------------------------------------
const g11 = () => constructionInterest({ monthlyDraws: new Array<number>(12).fill(1_000_000), annualRate: 0.08 });

// ---- G13 -------------------------------------------------------------------
const g13Flows = [-1_000_000, ...new Array<number>(11).fill(10_000), 1_010_000];

// ---- G14 -------------------------------------------------------------------
const g14Noi = 1_200_000 - 90_000 - 57_000;

export const goldenCases: readonly CheckCase[] = [
  {
    id: "G1",
    title: "Loan",
    origin: "spec",
    inputs: "$10,000,000 at 6.00%, 30-year amortization, monthly.",
    checks: [
      { label: "Payment", expected: 59_955.05, tolerance: USD, format: "usd", actual: () => levelPayment(10_000_000, 0.06, 360) },
      { label: "Balance after 60 payments", expected: 9_305_435.68, tolerance: USD, format: "usd", actual: () => balanceAfterPayments(10_000_000, 0.06, 360, 60) },
    ],
  },
  {
    id: "G2",
    title: "Loan sizing",
    origin: "spec",
    inputs: "Lender NOI $1,000,000, value at 6.00% cap, 65% LTV, 1.25x DSCR at 6.25% with 30-year amortization, 9.0% debt yield.",
    checks: [
      usd("LTV limit", 10_833_333, () => g2().ltvLimit),
      usd("DSCR limit", 10_827_482, () => g2().dscrLimit),
      usd("Debt yield limit", 11_111_111, () => g2().debtYieldLimit),
      text("Binding test", "DSCR", () => g2().binding),
    ],
  },
  {
    id: "G3",
    title: "Unlevered returns, annual",
    origin: "spec",
    inputs: "Price $10,000,000. Year 1 NOI $600,000, growing 3%. Sale at end of year 5 at a 6.25% cap on year 6 NOI. Selling costs 2%.",
    checks: [
      usd("Gross sale", 11_129_031, () => g3().sale.grossPrice),
      usd("Net sale", 10_906_450, () => g3().sale.netOfSellingCosts),
      pct("Unlevered IRR", 0.07891, () => irrValue(g3().unlevered.irr)),
      mult("Unlevered multiple", 1.409, () => g3().unlevered.multiple ?? NaN),
    ],
  },
  {
    id: "G4",
    title: "Levered returns",
    origin: "spec",
    inputs: "G3 with a $6,000,000 loan at 6.00%, 30-year amortization. Debt service is monthly, summed by year.",
    checks: [
      usd("Annual debt service", 431_676, () => g4().years[0]!.debtService),
      usd("Loan balance after year 5", 5_583_261, () => g4().sale.loanPayoff),
      mult("Year 1 DSCR", 1.39, () => g4().years[0]!.dscr ?? NaN),
      pct("Year 1 cash-on-cash", 0.04208, () => g4().yearOneCashOnCash, 0.00005),
      pct("Levered IRR", 0.10416, () => irrValue(g4().levered.irr)),
      mult("Levered multiple", 1.588, () => g4().levered.multiple ?? NaN),
    ],
  },
  {
    id: "G5",
    title: "Waterfall, annual",
    origin: "spec",
    inputs:
      "Equity $10,000,000, 90% LP and 10% GP. 8% preferred return compounded annually, then return of capital, then 20% promote. Distributions in years 1 to 5: $500,000, $600,000, $700,000, $800,000, $16,000,000.",
    checks: [
      usd("Year 5 preferred return paid", 1_576_729, () => g5().periods[5]!.preferredReturnPaid),
      usd("Year 5 capital returned", 10_000_000, () => g5().periods[5]!.capitalReturned),
      usd("Year 5 remaining cash", 4_423_271, () => g5().periods[5]!.aboveHurdle),
      usd("Year 5 promote", 884_654, () => g5().periods[5]!.promote),
      usd("LP year 5 cash", 13_603_811, () => g5().periods[5]!.lpCash),
      pct("LP IRR", 0.13229, () => irrValue(g5().lp.irr)),
      mult("LP multiple", 1.772, () => g5().lp.multiple ?? NaN),
      usd("GP year 5 cash", 2_396_189, () => g5().periods[5]!.gpCash),
      pct("GP IRR", 0.23107, () => irrValue(g5().gp.irr)),
      pct("Deal IRR", 0.14389, () => irrValue(g5().deal.irr)),
    ],
  },
  {
    id: "G6",
    title: "Net effective rent, undiscounted",
    origin: "spec",
    inputs: "60-month lease. $24.00/SF/year, 3% annual increases, first 6 months free, $40.00/SF improvements, commission 6% of rent paid.",
    checks: [
      { label: "Rent paid per SF", expected: 115.42, tolerance: 0.01, format: "usd2", actual: () => g6().rentPaidPerSf },
      { label: "Commission per SF", expected: 6.93, tolerance: 0.01, format: "usd2", actual: () => g6().commissionPerSf },
      { label: "Net effective rent per SF per year", expected: 13.7, tolerance: 0.01, format: "usd2", actual: () => g6().netEffectiveRentPerSfYear },
    ],
  },
  {
    id: "G7",
    title: "Base-year stop",
    origin: "spec",
    inputs: "10,000 SF. Base-year expenses $10.00/SF, current year $10.50/SF. Then expenses fall to $9.50/SF.",
    checks: [
      usd("Recovery at $10.50/SF", 5_000, () => baseYearRecovery({ tenantSf: 10_000, baseYearExpensePerSf: 10, currentExpensePerSf: 10.5 })),
      usd("Recovery at $9.50/SF", 0, () => baseYearRecovery({ tenantSf: 10_000, baseYearExpensePerSf: 10, currentExpensePerSf: 9.5 })),
    ],
  },
  {
    id: "G8",
    title: "Percentage rent",
    origin: "spec",
    inputs: "Base rent $200,000, 6% rate, natural breakpoint, sales $5,000,000. Then sales of $3,000,000.",
    checks: [
      usd("Natural breakpoint", 3_333_333, () => naturalBreakpoint(200_000, 0.06)),
      usd("Percentage rent at $5,000,000 sales", 100_000, () => percentageRent({ baseRent: 200_000, rate: 0.06, sales: 5_000_000 })),
      usd("Percentage rent at $3,000,000 sales", 0, () => percentageRent({ baseRent: 200_000, rate: 0.06, sales: 3_000_000 })),
    ],
  },
  {
    id: "G9",
    title: "Utah property tax",
    origin: "spec",
    inputs: "Value $20,000,000 at an illustrative 1.10% rate. Apartments get the 45% residential exemption; industrial does not.",
    checks: [
      usd("Qualifying apartments", 121_000, () => propertyTax({ marketValue: 20_000_000, taxRate: 0.011, exemptShare: 0.45 })),
      usd("Industrial", 220_000, () => propertyTax({ marketValue: 20_000_000, taxRate: 0.011, exemptShare: 0 })),
    ],
  },
  {
    id: "G10",
    title: "Refinance gap",
    origin: "spec",
    inputs: "NOI $1,400,000, 6.50% cap, 60% LTV, 1.30x DSCR at 7.00% with 30-year amortization, 10% debt yield. Maturing balance $14,200,000.",
    checks: [
      usd("LTV limit", 12_923_077, () => g10().ltvLimit),
      usd("DSCR limit", 13_489_141, () => g10().dscrLimit),
      usd("Debt yield limit", 14_000_000, () => g10().debtYieldLimit),
      text("Binding test", "LTV", () => g10().binding),
      usd("Gap before costs", 1_276_923, () => refinanceGap(14_200_000, g10().maxLoan)),
    ],
  },
  {
    id: "G11",
    title: "Construction interest",
    origin: "spec",
    inputs: "Twelve draws of $1,000,000 at the start of each month, 8.00% annual rate, interest capitalized monthly.",
    checks: [
      usd("Ending balance", 12_532_926, () => g11().endingBalance),
      usd("Interest", 532_926, () => g11().totalInterest),
    ],
  },
  {
    id: "G12",
    title: "Residual land value",
    origin: "spec",
    inputs: "Stabilized NOI $3,000,000, required yield on cost 6.55%, all costs except land $41,000,000.",
    checks: [
      usd("Maximum total cost", 45_801_527, () => residualLandValue({ stabilizedNoi: 3_000_000, requiredYieldOnCost: 0.0655, costsExcludingLand: 41_000_000 }).maximumTotalCost),
      usd("Residual land value", 4_801_527, () => residualLandValue({ stabilizedNoi: 3_000_000, requiredYieldOnCost: 0.0655, costsExcludingLand: 41_000_000 }).residualLandValue),
    ],
  },
  {
    id: "G13",
    title: "IRR annualization",
    origin: "spec",
    inputs: "Invest $1,000,000, receive $10,000 a month for 12 months, plus $1,000,000 in month 12.",
    checks: [
      pct("Monthly IRR", 0.01, () => irrValue(solve(g13Flows))),
      pct("Annualized IRR", 0.12683, () => annualizeRate(irrValue(solve(g13Flows)), 12)),
    ],
  },
  {
    id: "G14",
    title: "Offering memo (the worked trap in SPEC section 9), taxes held at the $20M assessment",
    origin: "spec",
    inputs: "Asking price $20,000,000. Broker NOI $1,200,000. Tax reassessment $90,000 and a $57,000 management fee are missing.",
    checks: [
      pct("Apparent cap rate", 0.06, () => capRate(1_200_000, 20_000_000)),
      usd("Corrected NOI", 1_053_000, () => g14Noi),
      pct("Corrected cap rate", 0.05265, () => capRate(g14Noi, 20_000_000), 0.000005),
      usd("Supportable price at a 6.00% cap, taxes held at the $20M assessment", 17_550_000, () => valueAtCap(g14Noi, 0.06)),
    ],
  },
];


