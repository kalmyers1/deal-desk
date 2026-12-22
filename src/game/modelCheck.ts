/**
 * Checks a player's own model against the engine (SPEC section 10, "Excel import").
 *
 * The player's ASSUMPTIONS are run through the engine, and the results he
 * reports from his own workbook are compared with what the engine gets.
 * A difference outside tolerance is a MODELING error: the model does not
 * calculate what its own assumptions imply. Whether the assumptions are
 * sensible is a JUDGMENT question and is deliberately not answered here.
 *
 * For each difference the engine is rerun with one common mistake built in.
 * If a mistaken version reproduces the player's numbers, that mistake is
 * suggested as the likely cause.
 */
import { irr, projectDeal, projectMultifamily, underwrite } from "../engine";
import type { DealInputs, IrrResult, UnderwritingInputs } from "../engine";
import { tuningNumber } from "../schema/figures";
import type { Submission } from "./submission";

export interface ModelOutputs {
  readonly noiYear1: number;
  readonly salePrice: number;
  readonly unleveredIrr: number | null;
  readonly leveredIrr: number | null;
  readonly equityMultiple: number | null;
  readonly dscrYear1: number | null;
}

export interface Comparison {
  readonly key: keyof ModelOutputs;
  readonly label: string;
  readonly yours: number;
  readonly engine: number | null;
  readonly difference: number | null;
  readonly toleranceText: string;
  readonly within: boolean;
}

export interface ModelCheck {
  readonly comparisons: readonly Comparison[];
  /** True when every reported result is within tolerance. Vacuously true when none was reported. */
  readonly allWithin: boolean;
  readonly reportedCount: number;
  /** Plain-language suggestions of what may have gone wrong. Empty when nothing matched. */
  readonly likelyCauses: readonly string[];
}

type Mistake =
  | "exitOnFinalYearNoi"
  | "noSellingCosts"
  | "closingCostsLeftOut"
  | "capitalLeftOut"
  | "reservesAboveNoi"
  | "payoffAtOriginalBalance"
  | "annualDebtService"
  | "otherTiming";

const MISTAKES: readonly { id: Mistake; text: string }[] = [
  { id: "exitOnFinalYearNoi", text: "The sale price uses the final year's NOI. The convention here is NOI for the 12 months after the sale." },
  { id: "noSellingCosts", text: "Selling costs are missing from the sale proceeds." },
  { id: "closingCostsLeftOut", text: "Closing costs and the lender's fee are missing from the money invested at the start." },
  { id: "capitalLeftOut", text: "Reserves and one-time capital spending are missing from the yearly cash flow." },
  { id: "reservesAboveNoi", text: "Reserves are deducted above NOI. Here they sit below NOI, so they reduce cash flow but not NOI or the sale price." },
  { id: "payoffAtOriginalBalance", text: "The loan is repaid at its original amount. The balance has been paid down by the time of sale." },
  { id: "annualDebtService", text: "Debt service is calculated from one payment a year. The loan is paid monthly, which gives a different yearly total and balance." },
  { id: "otherTiming", text: "The IRR looks as if it was calculated on the other timing (annual against monthly) from the one stated." },
];

const unique = (result: IrrResult): number | null => (result.kind === "unique" ? result.rate : null);

function outputsWith(inputs: UnderwritingInputs, mistake: Mistake | null): ModelOutputs | null {
  const holdMonths = inputs.holdYears * 12;
  const timing = mistake === "otherTiming" ? (inputs.timing === "annual" ? "monthly" : "annual") : inputs.timing;
  const income = projectMultifamily(inputs.income, holdMonths + 12);
  let monthlyNoi = income.months.map((m) => m.noi);
  let monthlyCapital = income.months.slice(0, holdMonths).map((m) => m.capital);
  if (mistake === "exitOnFinalYearNoi") for (let m = holdMonths; m < holdMonths + 12; m++) monthlyNoi[m] = monthlyNoi[m - 12]!;
  if (mistake === "capitalLeftOut") monthlyCapital = monthlyCapital.map(() => 0);
  if (mistake === "reservesAboveNoi") {
    monthlyNoi = monthlyNoi.map((noi, m) => noi - income.months[m]!.reserves);
    monthlyCapital = monthlyCapital.map((capital, m) => capital - income.months[m]!.reserves);
  }
  const loan = inputs.loan;
  const dealInputs: DealInputs = {
    purchasePrice: inputs.purchasePrice,
    closingCosts: mistake === "closingCostsLeftOut" ? 0 : inputs.closingCosts,
    monthlyNoi,
    monthlyCapital,
    holdMonths,
    exitCapRate: inputs.exitCapRate,
    sellingCostRate: mistake === "noSellingCosts" ? 0 : inputs.sellingCostRate,
    loan: loan
      ? {
          amount: loan.amount,
          annualRate: loan.annualRate,
          amortizationMonths: Math.round(loan.amortizationYears * 12),
          interestOnlyMonths: loan.interestOnlyMonths,
          feeRate: mistake === "closingCostsLeftOut" ? 0 : loan.feeRate,
          prepaymentCostRate: loan.prepaymentCostRate,
          dayCount: "30/360",
          startDate: null,
        }
      : null,
    timing,
  };
  const deal = projectDeal(dealInputs);
  let leveredIrr = loan ? unique(deal.levered.irr) : null;
  let multiple = deal.levered.multiple;
  let dscr = deal.years[0]!.dscr;

  if (mistake === "payoffAtOriginalBalance" || mistake === "annualDebtService") {
    if (!loan || timing !== "annual") return null;
    const flows = [...deal.levered.flows];
    if (mistake === "payoffAtOriginalBalance") {
      flows[flows.length - 1]! -= (loan.amount - deal.sale.loanPayoff) * (1 + loan.prepaymentCostRate);
    } else {
      if (!(loan.amortizationYears > 0) || loan.interestOnlyMonths > 0) return null;
      const r = loan.annualRate;
      const n = loan.amortizationYears;
      const payment = r === 0 ? loan.amount / n : (loan.amount * r) / (1 - (1 + r) ** -n);
      let balance = loan.amount;
      for (let y = 0; y < inputs.holdYears; y++) {
        flows[y + 1] = deal.years[y]!.cashFlowBeforeDebt - payment;
        balance = balance * (1 + r) - payment;
      }
      flows[inputs.holdYears]! += deal.sale.netOfSellingCosts - balance * (1 + loan.prepaymentCostRate);
      dscr = deal.years[0]!.noi / payment;
    }
    leveredIrr = unique(irr(flows));
    const paid = -flows.filter((f) => f < 0).reduce((t, f) => t + f, 0);
    multiple = paid > 0 ? flows.filter((f) => f > 0).reduce((t, f) => t + f, 0) / paid : null;
  }

  return {
    noiYear1: deal.years[0]!.noi,
    salePrice: deal.sale.grossPrice,
    unleveredIrr: unique(deal.unlevered.irr),
    leveredIrr,
    equityMultiple: multiple,
    dscrYear1: loan ? dscr : null,
  };
}

/** What the engine gets from the player's assumptions, with nothing changed. */
export function engineOutputs(inputs: UnderwritingInputs): ModelOutputs {
  const result = underwrite(inputs);
  return {
    noiYear1: result.noiByYear[0]!,
    salePrice: result.deal.sale.grossPrice,
    unleveredIrr: unique(result.unleveredIrr.irr),
    leveredIrr: inputs.loan ? unique(result.leveredIrr.irr) : null,
    equityMultiple: result.leveredMultiple,
    dscrYear1: result.dscrByYear[0] ?? null,
  };
}

interface Rule {
  readonly key: keyof ModelOutputs;
  readonly label: string;
  readonly within: (yours: number, engine: number) => boolean;
  readonly toleranceText: string;
}

function rules(): Rule[] {
  const irrBps = tuningNumber("excelImport.irrToleranceBps");
  const multipleTol = tuningNumber("excelImport.multipleTolerance");
  const noiTol = tuningNumber("excelImport.noiTolerance");
  const relative = (tol: number) => (yours: number, engine: number) => Math.abs(yours - engine) <= Math.abs(engine) * tol + 0.5;
  const absolute = (tol: number) => (yours: number, engine: number) => Math.abs(yours - engine) <= tol + 1e-9;
  return [
    { key: "noiYear1", label: "NOI, year 1", within: relative(noiTol), toleranceText: `within ${(noiTol * 100).toFixed(0)}%` },
    { key: "salePrice", label: "Sale price", within: relative(noiTol), toleranceText: `within ${(noiTol * 100).toFixed(0)}%` },
    { key: "unleveredIrr", label: "Unlevered IRR", within: absolute(irrBps / 10_000), toleranceText: `within ${irrBps} basis points` },
    { key: "leveredIrr", label: "Levered IRR", within: absolute(irrBps / 10_000), toleranceText: `within ${irrBps} basis points` },
    { key: "equityMultiple", label: "Equity multiple", within: absolute(multipleTol), toleranceText: `within ${multipleTol}x` },
    { key: "dscrYear1", label: "DSCR, year 1", within: absolute(multipleTol), toleranceText: `within ${multipleTol}x` },
  ];
}

export function reportedOutputs(submission: Submission): Partial<Record<keyof ModelOutputs, number>> {
  const out: Partial<Record<keyof ModelOutputs, number>> = {};
  for (const key of ["noiYear1", "salePrice", "unleveredIrr", "leveredIrr", "equityMultiple", "dscrYear1"] as const) {
    const value = submission[`out_${key}`];
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

export function checkModel(inputs: UnderwritingInputs, reported: Partial<Record<keyof ModelOutputs, number>>): ModelCheck {
  const engine = engineOutputs(inputs);
  const all = rules();
  const comparisons: Comparison[] = [];
  for (const rule of all) {
    const yours = reported[rule.key];
    if (yours === undefined) continue;
    const value = engine[rule.key];
    comparisons.push({
      key: rule.key,
      label: rule.label,
      yours,
      engine: value,
      difference: value === null ? null : yours - value,
      toleranceText: rule.toleranceText,
      within: value !== null && rule.within(yours, value),
    });
  }
  const allWithin = comparisons.every((c) => c.within);
  const likelyCauses: string[] = [];
  if (!allWithin) {
    for (const mistake of MISTAKES) {
      let candidate: ModelOutputs | null;
      try {
        candidate = outputsWith(inputs, mistake.id);
      } catch {
        candidate = null;
      }
      if (!candidate) continue;
      // A mistake explains the model when it brings EVERY reported result within tolerance.
      const explains = all.every((rule) => {
        const yours = reported[rule.key];
        if (yours === undefined) return true;
        const value = candidate[rule.key];
        return value !== null && rule.within(yours, value);
      });
      if (explains) likelyCauses.push(mistake.text);
    }
  }
  return { comparisons, allWithin, reportedCount: comparisons.length, likelyCauses };
}
