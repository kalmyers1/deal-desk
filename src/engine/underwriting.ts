/**
 * Underwriting: the player's assumptions in, the measures in SPEC section 10 out.
 *
 * ONE ENGINE. The in-game model, the Excel check, actual results and the
 * post-mortem all call `underwrite` (or the functions under it). The Excel
 * Submission sheet, the in-game form and the locked record are all generated
 * from `UnderwritingInputs` (DECISIONS D-013), whose checked shape lives in
 * src/schema/underwriting.ts.
 *
 * Every IRR this file returns carries its timing, because the same deal
 * returns more on monthly timing than on annual (D-002). Never show an IRR
 * without its timing label.
 */
import { projectDeal } from "./deal";
import type { DealLoan, DealResult, Timing } from "./deal";
import type { DayCount } from "./dayCount";
import type { IrrResult } from "./irr";
import { projectMultifamily, valueForYear } from "./multifamily";
import type { ByYear, MultifamilyInputs, MultifamilyYear } from "./multifamily";
import { effectiveTaxRate } from "./valuation";
import { runWaterfall } from "./waterfall";
import type { WaterfallResult } from "./waterfall";

export interface UnderwritingLoan {
  readonly amount: number;
  readonly annualRate: number;
  /** 0 means interest-only throughout. */
  readonly amortizationYears: number;
  readonly interestOnlyMonths: number;
  readonly feeRate: number;
  readonly prepaymentCostRate: number;
  readonly dayCount: DayCount;
}

export interface EquityStructure {
  /** Outside investors' share of the equity. The player holds the rest. */
  readonly lpShare: number;
  readonly prefRate: number;
  readonly promote: number;
}

/**
 * Property tax in the year after sale, which sets the exit price (D-004).
 *  "asProjected": use the tax already in the projection.
 *  "reassessedAtSalePrice": the buyer expects tax to reset to the price he
 *   pays, so price and tax are solved together.
 */
export type ExitTaxAssumption =
  | { readonly mode: "asProjected" }
  | { readonly mode: "reassessedAtSalePrice"; readonly taxRate: number; readonly exemptShare: number; readonly assessedShareOfPrice: number };

export interface UnderwritingInputs {
  readonly assetType: "multifamily";
  /** Required. How cash is timed for every IRR in the result. */
  readonly timing: Timing;
  readonly purchasePrice: number;
  readonly closingCosts: number;
  readonly income: MultifamilyInputs;
  readonly holdYears: number;
  readonly exitCapRate: number;
  readonly sellingCostRate: number;
  readonly exitTax: ExitTaxAssumption;
  readonly loan: UnderwritingLoan | null;
  /** Null when the deal is funded with the player's own cash only. */
  readonly equity: EquityStructure | null;
  /** The year the player considers the property stabilized, for yield on cost. */
  readonly stabilizedYear: number;
  /** The player's written reasons for buying. Locked with the record. */
  readonly reasonsForBuying: string;
  /** What the player says would prove him wrong. Locked with the record. */
  readonly whatWouldProveMeWrong: string;
}

export interface LabelledIrr {
  readonly irr: IrrResult;
  readonly timing: Timing;
}

export interface SensitivityTable {
  readonly measure: "levered IRR" | "unlevered IRR";
  readonly timing: Timing;
  readonly rowLabel: string;
  readonly columnLabel: string;
  readonly rows: readonly number[];
  readonly columns: readonly number[];
  /** cells[row][column]. Null where there is no single IRR. */
  readonly cells: readonly (readonly (number | null)[])[];
}

export interface UnderwritingResult {
  readonly timing: Timing;
  readonly incomeByYear: readonly MultifamilyYear[];
  readonly noiByYear: readonly number[];
  readonly deal: DealResult;
  readonly goingInCapRate: number;
  /** Stabilized-year NOI / (price + closing costs + loan fees + capital spent through that year). */
  readonly stabilizedYieldOnCost: number;
  readonly dscrByYear: readonly (number | null)[];
  readonly debtYield: number | null;
  readonly loanToPurchasePrice: number | null;
  readonly yearOneCashOnCash: number;
  readonly unleveredIrr: LabelledIrr;
  readonly leveredIrr: LabelledIrr;
  readonly unleveredMultiple: number | null;
  readonly leveredMultiple: number | null;
  /** (Year 1 operating expenses + debt service) / year 1 potential gross income. */
  readonly breakevenOccupancy: number;
  readonly exit: { readonly propertyTaxUsed: number; readonly propertyTaxProjected: number };
  /** Null when there is no equity structure (own cash only). */
  readonly waterfall: WaterfallResult | null;
  readonly lpIrr: LabelledIrr | null;
  readonly gpIrr: LabelledIrr | null;
}

function toDealLoan(loan: UnderwritingLoan | null): DealLoan | null {
  if (!loan) return null;
  return {
    amount: loan.amount,
    annualRate: loan.annualRate,
    amortizationMonths: Math.round(loan.amortizationYears * 12),
    interestOnlyMonths: loan.interestOnlyMonths,
    feeRate: loan.feeRate,
    prepaymentCostRate: loan.prepaymentCostRate,
    dayCount: loan.dayCount,
    startDate: null,
  };
}

function uniqueRate(result: IrrResult): number | null {
  return result.kind === "unique" ? result.rate : null;
}

export function underwrite(inputs: UnderwritingInputs): UnderwritingResult {
  const { timing, holdYears } = inputs;
  if (!Number.isInteger(holdYears) || holdYears <= 0) throw new RangeError("Hold period must be a whole number of years above zero");
  if (!Number.isInteger(inputs.stabilizedYear) || inputs.stabilizedYear < 1 || inputs.stabilizedYear > holdYears + 1) {
    throw new RangeError("Stabilized year must fall within the hold period or the year after sale");
  }
  if (inputs.loan && inputs.loan.dayCount !== "30/360") {
    throw new RangeError("Underwriting uses 30/360 loans. Actual/360 needs calendar dates and is applied to real loans in the game.");
  }
  const holdMonths = holdYears * 12;
  const income = projectMultifamily(inputs.income, holdMonths + 12);
  const monthlyNoi = income.months.map((m) => m.noi);
  const monthlyCapital = income.months.slice(0, holdMonths).map((m) => m.capital);

  // Exit-year property tax (D-004).
  const forward = income.years[holdYears]!;
  const propertyTaxProjected = forward.propertyTax;
  let propertyTaxUsed = propertyTaxProjected;
  if (inputs.exitTax.mode === "reassessedAtSalePrice") {
    // The management fee is a share of income, not of tax, so NOI before tax is unaffected by the tax figure.
    const t = effectiveTaxRate(inputs.exitTax.taxRate, inputs.exitTax.exemptShare) * inputs.exitTax.assessedShareOfPrice;
    const noiBeforeTax = forward.noi + propertyTaxProjected;
    const price = noiBeforeTax / (inputs.exitCapRate + t);
    propertyTaxUsed = price * t;
    const monthlyShift = (propertyTaxUsed - propertyTaxProjected) / 12;
    for (let m = holdMonths; m < holdMonths + 12; m++) monthlyNoi[m]! -= monthlyShift;
  }

  const deal = projectDeal({
    purchasePrice: inputs.purchasePrice,
    closingCosts: inputs.closingCosts,
    monthlyNoi,
    monthlyCapital,
    holdMonths,
    exitCapRate: inputs.exitCapRate,
    sellingCostRate: inputs.sellingCostRate,
    loan: toDealLoan(inputs.loan),
    timing,
  });

  const stabilized = income.years[inputs.stabilizedYear - 1]!;
  const capitalThroughStabilization = income.months
    .slice(0, Math.min(inputs.stabilizedYear, holdYears) * 12)
    .reduce((total, m) => total + m.renovationCost, 0);
  const stabilizedYieldOnCost = stabilized.noi / (deal.sourcesAndUses.uses.total + capitalThroughStabilization);

  const yearOne = income.years[0]!;
  const potentialGrossIncome = yearOne.grossPotentialRent + yearOne.otherIncome + yearOne.utilityReimbursement;
  const breakevenOccupancy = (yearOne.totalExpenses + deal.years[0]!.debtService) / potentialGrossIncome;

  let waterfall: WaterfallResult | null = null;
  if (inputs.equity) {
    const flows = deal.levered.flows;
    waterfall = runWaterfall({
      contributions: flows.map((f) => (f < 0 ? -f : 0)),
      distributions: flows.map((f) => (f > 0 ? f : 0)),
      lpShare: inputs.equity.lpShare,
      prefRate: inputs.equity.prefRate,
      promoteTiers: [{ promote: inputs.equity.promote, untilEquityIrr: null }],
      periodsPerYear: timing === "monthly" ? 12 : 1,
    });
  }

  return {
    timing,
    incomeByYear: income.years,
    noiByYear: income.years.map((y) => y.noi),
    deal,
    goingInCapRate: deal.goingInCapRate,
    stabilizedYieldOnCost,
    dscrByYear: deal.years.map((y) => y.dscr),
    debtYield: deal.debtYield,
    loanToPurchasePrice: deal.loanToPurchasePrice,
    yearOneCashOnCash: deal.yearOneCashOnCash,
    unleveredIrr: { irr: deal.unlevered.irr, timing },
    leveredIrr: { irr: deal.levered.irr, timing },
    unleveredMultiple: deal.unlevered.multiple,
    leveredMultiple: deal.levered.multiple,
    breakevenOccupancy,
    exit: { propertyTaxUsed, propertyTaxProjected },
    waterfall,
    lpIrr: waterfall ? { irr: waterfall.lp.irr, timing } : null,
    gpIrr: waterfall ? { irr: waterfall.gp.irr, timing } : null,
  };
}

function shiftByYear(value: ByYear, delta: number, years: number): number[] {
  return Array.from({ length: years }, (_, y) => valueForYear(value, y) + delta);
}

const EXIT_CAP_STEPS = [-0.005, -0.0025, 0, 0.0025, 0.005];
const RENT_GROWTH_STEPS = [-0.01, -0.005, 0, 0.005, 0.01];
const PRICE_STEPS = [-0.1, -0.05, 0, 0.05, 0.1];
const RATE_STEPS = [-0.01, -0.005, 0, 0.005, 0.01];

/**
 * The two sensitivity tables in SPEC section 10. Each cell reruns the whole
 * underwriting with two inputs changed and everything else held.
 *  1. Exit cap rate against rent growth (growth shifted by the same amount in every year).
 *  2. Purchase price against interest rate. The loan keeps the same share of
 *     price, so a higher price means a proportionally larger loan. Omitted with no loan.
 */
export function sensitivityTables(inputs: UnderwritingInputs): { exitCapVsRentGrowth: SensitivityTable; priceVsInterestRate: SensitivityTable | null } {
  const levered = inputs.loan !== null;
  const measure = levered ? "levered IRR" : "unlevered IRR";
  const read = (candidate: UnderwritingInputs): number | null => {
    try {
      const result = underwrite(candidate);
      return uniqueRate(levered ? result.leveredIrr.irr : result.unleveredIrr.irr);
    } catch {
      return null;
    }
  };
  const years = inputs.holdYears + 1;

  const exitCapVsRentGrowth: SensitivityTable = {
    measure,
    timing: inputs.timing,
    rowLabel: "Exit cap rate",
    columnLabel: "Rent growth, each year",
    rows: EXIT_CAP_STEPS.map((d) => inputs.exitCapRate + d),
    columns: RENT_GROWTH_STEPS,
    cells: EXIT_CAP_STEPS.map((capDelta) =>
      RENT_GROWTH_STEPS.map((growthDelta) =>
        read({
          ...inputs,
          exitCapRate: inputs.exitCapRate + capDelta,
          income: { ...inputs.income, marketRentGrowth: shiftByYear(inputs.income.marketRentGrowth, growthDelta, years) },
        }),
      ),
    ),
  };

  const loan = inputs.loan;
  const priceVsInterestRate: SensitivityTable | null = loan
    ? {
        measure: "levered IRR",
        timing: inputs.timing,
        rowLabel: "Purchase price",
        columnLabel: "Interest rate",
        rows: PRICE_STEPS.map((d) => inputs.purchasePrice * (1 + d)),
        columns: RATE_STEPS.map((d) => loan.annualRate + d),
        cells: PRICE_STEPS.map((priceDelta) =>
          RATE_STEPS.map((rateDelta) =>
            loan.annualRate + rateDelta < 0
              ? null
              : read({
                  ...inputs,
                  purchasePrice: inputs.purchasePrice * (1 + priceDelta),
                  loan: { ...loan, amount: loan.amount * (1 + priceDelta), annualRate: loan.annualRate + rateDelta },
                }),
          ),
        ),
      }
    : null;

  return { exitCapVsRentGrowth, priceVsInterestRate };
}
