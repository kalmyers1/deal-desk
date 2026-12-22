/** Development measures (SPEC section 16): construction interest, residual land value and the main yields. */

export interface ConstructionInterestResult {
  readonly endingBalance: number;
  readonly totalDraws: number;
  readonly totalInterest: number;
  readonly months: readonly { month: number; draw: number; interest: number; endingBalance: number }[];
}

/**
 * Interest on a construction loan. Each draw is taken at the START of its
 * month; interest for the month accrues on the balance including that draw
 * and is added to the loan (capitalized) at month end.
 */
export function constructionInterest(inputs: { monthlyDraws: readonly number[]; annualRate: number }): ConstructionInterestResult {
  if (inputs.annualRate < 0) throw new RangeError("Rate cannot be negative");
  let balance = 0;
  let totalInterest = 0;
  let totalDraws = 0;
  const months = inputs.monthlyDraws.map((draw, i) => {
    if (draw < 0) throw new RangeError("A draw cannot be negative");
    balance += draw;
    totalDraws += draw;
    const interest = (balance * inputs.annualRate) / 12;
    balance += interest;
    totalInterest += interest;
    return { month: i + 1, draw, interest, endingBalance: balance };
  });
  return { endingBalance: balance, totalDraws, totalInterest, months };
}

/** Stabilized NOI / total project cost. */
export function yieldOnCost(stabilizedNoi: number, totalCost: number): number {
  if (!(totalCost > 0)) throw new RangeError("Total cost must be greater than zero");
  return stabilizedNoi / totalCost;
}

/** Yield on cost minus the market cap rate for the finished product. */
export function developmentSpread(yieldOnCostValue: number, marketCapRate: number): number {
  return yieldOnCostValue - marketCapRate;
}

/** (Value on completion - total cost) / total cost. */
export function profitMarginOnCost(completedValue: number, totalCost: number): number {
  if (!(totalCost > 0)) throw new RangeError("Total cost must be greater than zero");
  return (completedValue - totalCost) / totalCost;
}

/** The most a developer can pay for land and still reach the required yield on cost. */
export function residualLandValue(inputs: { stabilizedNoi: number; requiredYieldOnCost: number; costsExcludingLand: number }): { maximumTotalCost: number; residualLandValue: number } {
  if (!(inputs.requiredYieldOnCost > 0)) throw new RangeError("Required yield on cost must be greater than zero");
  const maximumTotalCost = inputs.stabilizedNoi / inputs.requiredYieldOnCost;
  return { maximumTotalCost, residualLandValue: maximumTotalCost - inputs.costsExcludingLand };
}
