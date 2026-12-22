/**
 * Loan sizing (SPEC section 12): the largest loan is the lowest of the LTV,
 * DSCR and debt yield limits, using the LENDER's NOI and value.
 */
import { annualLoanConstant } from "./loan";

export interface SizingInputs {
  /** The lender's underwritten NOI, not the borrower's. */
  readonly lenderNoi: number;
  /** The lender's value (appraisal, or lender NOI at the lender's cap rate). */
  readonly value: number;
  readonly maxLtv: number;
  readonly minDscr: number;
  /** The rate the lender sizes at, which may be above the note rate. */
  readonly sizingRate: number;
  /** 0 sizes on interest-only debt service. */
  readonly amortizationMonths: number;
  readonly minDebtYield: number;
}

export type BindingTest = "LTV" | "DSCR" | "Debt yield";

export interface SizingResult {
  readonly ltvLimit: number;
  readonly dscrLimit: number;
  readonly debtYieldLimit: number;
  readonly maxLoan: number;
  readonly binding: BindingTest;
}

export function sizeLoan(inputs: SizingInputs): SizingResult {
  const { lenderNoi, value, maxLtv, minDscr, sizingRate, amortizationMonths, minDebtYield } = inputs;
  if (!(minDscr > 0) || !(minDebtYield > 0) || !(maxLtv > 0)) throw new RangeError("LTV, DSCR and debt yield limits must be greater than zero");
  const constant = annualLoanConstant(sizingRate, amortizationMonths);
  if (!(constant > 0)) throw new RangeError("Sizing rate must be greater than zero");
  const ltvLimit = value * maxLtv;
  const dscrLimit = lenderNoi / minDscr / constant;
  const debtYieldLimit = lenderNoi / minDebtYield;
  const maxLoan = Math.max(0, Math.min(ltvLimit, dscrLimit, debtYieldLimit));
  const binding: BindingTest = maxLoan === ltvLimit || (ltvLimit <= dscrLimit && ltvLimit <= debtYieldLimit) ? "LTV" : dscrLimit <= debtYieldLimit ? "DSCR" : "Debt yield";
  return { ltvLimit, dscrLimit, debtYieldLimit, maxLoan, binding };
}

/** Cash needed to pay off a maturing loan beyond what a new loan provides, before costs. */
export function refinanceGap(maturingBalance: number, newLoan: number): number {
  return Math.max(0, maturingBalance - newLoan);
}
