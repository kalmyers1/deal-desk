/**
 * One property, bought, held and sold: the cash flows and the return
 * measures in SPEC section 10.
 *
 * Conventions (SPEC section 17, DECISIONS D-002):
 *  - Inputs are monthly. Annual figures are sums of months.
 *  - `timing` says when cash is treated as arriving for the IRR:
 *      "annual"  each year's cash arrives at the end of that year, and the
 *                IRR is solved directly on yearly flows (how G3 and G4 are
 *                stated, and how most Excel models are built);
 *      "monthly" cash arrives month by month, the monthly IRR is solved and
 *                then annualized as (1 + monthly)^12 - 1.
 *    The same deal returns more on monthly timing because cash arrives sooner.
 *  - Debt service is always calculated monthly and summed by year.
 *  - Exit value = NOI for the 12 months AFTER the sale / exit cap rate.
 *  - NOI excludes debt service and capital items. Capital items (capex,
 *    tenant improvements, leasing commissions, reserves) are passed separately.
 *  - Equity multiple = all cash received / all cash paid in.
 *  - Year 1 cash-on-cash = year 1 cash flow after debt service and capital
 *    items / equity invested at closing.
 */
import type { CalendarDate } from "./calendarDate";
import type { DayCount } from "./dayCount";
import { annualizeIrr, equityMultiple, irr } from "./irr";
import type { IrrResult } from "./irr";
import { buildLoanSchedule } from "./loan";
import { sum } from "./money";
import { valueAtCap } from "./valuation";

export type Timing = "annual" | "monthly";

export interface DealLoan {
  readonly amount: number;
  readonly annualRate: number;
  /** 0 means interest-only throughout. */
  readonly amortizationMonths: number;
  readonly interestOnlyMonths: number;
  /** Origination fee as a share of the loan, paid at closing. */
  readonly feeRate: number;
  /** Cost of repaying at sale, as a share of the balance repaid. */
  readonly prepaymentCostRate: number;
  readonly dayCount: DayCount;
  readonly startDate: CalendarDate | null;
}

export interface DealInputs {
  readonly purchasePrice: number;
  readonly closingCosts: number;
  /** NOI for each month, covering the hold period PLUS the 12 months after sale. */
  readonly monthlyNoi: readonly number[];
  /** Capital items below NOI for each month of the hold. Shorter lists are padded with zero. */
  readonly monthlyCapital: readonly number[];
  readonly holdMonths: number;
  readonly exitCapRate: number;
  /** Share of the gross sale price. */
  readonly sellingCostRate: number;
  readonly loan: DealLoan | null;
  readonly timing: Timing;
}

export interface DealYear {
  readonly year: number;
  readonly noi: number;
  readonly capital: number;
  readonly interest: number;
  readonly principal: number;
  readonly debtService: number;
  readonly cashFlowBeforeDebt: number;
  readonly cashFlowAfterDebt: number;
  /** NOI / debt service. Null with no debt. */
  readonly dscr: number | null;
  readonly endingLoanBalance: number;
}

export interface ReturnSummary {
  /** One entry per period, starting with the investment at time 0. */
  readonly flows: readonly number[];
  /** Annual rate. Monthly solutions are already annualized. */
  readonly irr: IrrResult;
  readonly multiple: number | null;
  readonly invested: number;
}

export interface DealResult {
  readonly timing: Timing;
  readonly years: readonly DealYear[];
  readonly sale: {
    readonly forwardNoi: number;
    readonly grossPrice: number;
    readonly sellingCosts: number;
    readonly netOfSellingCosts: number;
    readonly loanPayoff: number;
    readonly prepaymentCost: number;
    readonly netToEquity: number;
  };
  readonly sourcesAndUses: {
    readonly sources: { readonly loan: number; readonly equity: number; readonly total: number };
    readonly uses: { readonly purchasePrice: number; readonly closingCosts: number; readonly loanFees: number; readonly total: number };
  };
  readonly unlevered: ReturnSummary;
  readonly levered: ReturnSummary;
  /** Year 1 NOI / purchase price. */
  readonly goingInCapRate: number;
  readonly yearOneCashOnCash: number;
  /** Loan / purchase price. Null with no debt. */
  readonly loanToPurchasePrice: number | null;
  /** Year 1 NOI / loan. Null with no debt. */
  readonly debtYield: number | null;
  /** Month-by-month flows, whatever the timing. Time 0 first. */
  readonly monthlyUnleveredFlows: readonly number[];
  readonly monthlyLeveredFlows: readonly number[];
}

/** A simple NOI path: a year-1 figure growing once a year, spread evenly over each year's months. */
export function growingMonthlyNoi(yearOneNoi: number, annualGrowth: number, years: number): number[] {
  const months: number[] = [];
  for (let year = 0; year < years; year++) {
    const monthly = (yearOneNoi * (1 + annualGrowth) ** year) / 12;
    for (let m = 0; m < 12; m++) months.push(monthly);
  }
  return months;
}

function summarize(monthlyFlows: readonly number[], timing: Timing): ReturnSummary {
  let flows: number[];
  if (timing === "monthly") {
    flows = [...monthlyFlows];
  } else {
    flows = [monthlyFlows[0]!];
    for (let start = 1; start < monthlyFlows.length; start += 12) flows.push(sum(monthlyFlows.slice(start, start + 12)));
  }
  const result = annualizeIrr(irr(flows), timing === "monthly" ? 12 : 1);
  return { flows, irr: result, multiple: equityMultiple(flows), invested: -sum(flows.filter((f) => f < 0)) };
}

export function projectDeal(inputs: DealInputs): DealResult {
  const { purchasePrice, closingCosts, monthlyNoi, monthlyCapital, holdMonths, exitCapRate, sellingCostRate, loan, timing } = inputs;
  if (!(purchasePrice > 0)) throw new RangeError("Purchase price must be greater than zero");
  if (closingCosts < 0) throw new RangeError("Closing costs cannot be negative");
  if (!Number.isInteger(holdMonths) || holdMonths <= 0) throw new RangeError("Hold period must be a whole number of months above zero");
  if (holdMonths % 12 !== 0) throw new RangeError("Hold period must be a whole number of years");
  if (monthlyNoi.length < holdMonths + 12) {
    throw new RangeError(`NOI is needed for the hold period plus the 12 months after sale (${holdMonths + 12} months, got ${monthlyNoi.length})`);
  }
  if (sellingCostRate < 0 || sellingCostRate >= 1) throw new RangeError("Selling costs must be between 0% and 100%");
  if (loan && !(loan.amount > 0)) throw new RangeError("Loan amount must be greater than zero (or pass no loan)");

  const schedule = loan
    ? buildLoanSchedule({
        principal: loan.amount,
        annualRate: loan.annualRate,
        amortizationMonths: loan.amortizationMonths,
        termMonths: holdMonths,
        interestOnlyMonths: loan.interestOnlyMonths,
        dayCount: loan.dayCount,
        startDate: loan.startDate,
      })
    : null;

  const loanFees = loan ? loan.amount * loan.feeRate : 0;
  const totalUses = purchasePrice + closingCosts + loanFees;
  const loanAmount = loan ? loan.amount : 0;
  const equity = totalUses - loanAmount;

  const forwardNoi = sum(monthlyNoi.slice(holdMonths, holdMonths + 12));
  const grossPrice = valueAtCap(forwardNoi, exitCapRate);
  const sellingCosts = grossPrice * sellingCostRate;
  const netOfSellingCosts = grossPrice - sellingCosts;
  const loanPayoff = schedule ? schedule.balloon : 0;
  const prepaymentCost = loan ? loanPayoff * loan.prepaymentCostRate : 0;
  const netToEquity = netOfSellingCosts - loanPayoff - prepaymentCost;

  const monthlyUnleveredFlows: number[] = [-(purchasePrice + closingCosts)];
  const monthlyLeveredFlows: number[] = [-equity];
  for (let m = 0; m < holdMonths; m++) {
    const beforeDebt = monthlyNoi[m]! - (monthlyCapital[m] ?? 0);
    const payment = schedule ? schedule.periods[m]!.payment : 0;
    monthlyUnleveredFlows.push(beforeDebt);
    monthlyLeveredFlows.push(beforeDebt - payment);
  }
  monthlyUnleveredFlows[holdMonths]! += netOfSellingCosts;
  monthlyLeveredFlows[holdMonths]! += netToEquity;

  const years: DealYear[] = [];
  for (let y = 0; y < holdMonths / 12; y++) {
    const from = y * 12;
    const to = from + 12;
    const noi = sum(monthlyNoi.slice(from, to));
    const capital = sum(monthlyCapital.slice(from, to));
    const periods = schedule ? schedule.periods.slice(from, to) : [];
    const interest = sum(periods.map((p) => p.interest));
    const principal = sum(periods.map((p) => p.principal));
    const debtService = interest + principal;
    years.push({
      year: y + 1,
      noi,
      capital,
      interest,
      principal,
      debtService,
      cashFlowBeforeDebt: noi - capital,
      cashFlowAfterDebt: noi - capital - debtService,
      dscr: debtService > 0 ? noi / debtService : null,
      endingLoanBalance: schedule ? schedule.periods[to - 1]!.endingBalance : 0,
    });
  }

  const yearOne = years[0]!;
  return {
    timing,
    years,
    sale: { forwardNoi, grossPrice, sellingCosts, netOfSellingCosts, loanPayoff, prepaymentCost, netToEquity },
    sourcesAndUses: {
      sources: { loan: loanAmount, equity, total: loanAmount + equity },
      uses: { purchasePrice, closingCosts, loanFees, total: totalUses },
    },
    unlevered: summarize(monthlyUnleveredFlows, timing),
    levered: summarize(monthlyLeveredFlows, timing),
    goingInCapRate: yearOne.noi / purchasePrice,
    yearOneCashOnCash: yearOne.cashFlowAfterDebt / equity,
    loanToPurchasePrice: loan ? loan.amount / purchasePrice : null,
    debtYield: loan ? yearOne.noi / loan.amount : null,
    monthlyUnleveredFlows,
    monthlyLeveredFlows,
  };
}
