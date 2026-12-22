/**
 * The equity waterfall (SPEC section 13, DECISIONS D-003).
 *
 * Default structure:
 *   1. Preferred return to all equity, pro rata.
 *   2. Return of capital to all equity, pro rata.
 *   3. Remaining cash: a promote share to the GP, the rest to all equity pro rata.
 *
 * Conventions, which real agreements vary:
 *  - Each distribution pays accrued preferred return first, then capital.
 *  - The preferred return accrues on unreturned capital plus unpaid preferred
 *    return, at the per-period rate that compounds to the annual rate:
 *    (1 + annual)^(1 / periods per year) - 1. With yearly periods this is
 *    "8% compounded annually". With monthly periods it gives the same result
 *    at each year end. It is identical to paying equity first until equity has
 *    earned an IRR equal to the preferred rate.
 *  - The GP's own money is equity like any other: it earns its pro rata share
 *    of everything paid to equity, and the promote on top.
 *  - Sponsor fees are not part of the waterfall. They are paid before it
 *    (D-014), so `distributions` here are already net of fees.
 *
 * Further promote tiers (e.g. 20% up to a 15% IRR, 30% above) are supported:
 * a tier ends when all the cash paid to equity so far amounts to that IRR on
 * the capital contributed.
 */
import { annualizeIrr, equityMultiple, irr, periodRate } from "./irr";
import type { IrrResult } from "./irr";

export interface PromoteTier {
  /** Share of this tier's cash paid to the GP as promote. */
  readonly promote: number;
  /** The tier runs until equity has earned this annual IRR. Null on the last tier, which has no end. */
  readonly untilEquityIrr: number | null;
}

export interface WaterfallInputs {
  /** Equity paid in each period, by LP and GP together. Period 0 is closing. */
  readonly contributions: readonly number[];
  /** Cash distributed each period, net of fees. Same length as contributions. */
  readonly distributions: readonly number[];
  /** The LP's share of equity. The GP holds the rest. */
  readonly lpShare: number;
  /** Annual preferred return. */
  readonly prefRate: number;
  readonly promoteTiers: readonly PromoteTier[];
  /** 1 for yearly periods, 12 for monthly. */
  readonly periodsPerYear: number;
}

export interface WaterfallPeriod {
  readonly period: number;
  readonly contribution: number;
  readonly distribution: number;
  readonly preferredReturnPaid: number;
  readonly capitalReturned: number;
  /** Cash left after preferred return and capital, split by the promote tiers. */
  readonly aboveHurdle: number;
  readonly promote: number;
  /** Everything paid to equity pro rata this period (excludes promote). */
  readonly toEquity: number;
  readonly lpCash: number;
  readonly gpCash: number;
  /** Balances after this period. */
  readonly unpaidPreferredReturn: number;
  readonly unreturnedCapital: number;
}

export interface PartyReturns {
  /** Net cash each period: received less paid in. */
  readonly flows: readonly number[];
  readonly irr: IrrResult;
  readonly multiple: number | null;
  readonly contributed: number;
  readonly received: number;
}

export interface WaterfallResult {
  readonly periods: readonly WaterfallPeriod[];
  readonly lp: PartyReturns;
  readonly gp: PartyReturns;
  readonly deal: PartyReturns;
  readonly totalPromote: number;
}

function party(flows: number[], paidIn: readonly number[], paidOut: readonly number[], periodsPerYear: number): PartyReturns {
  const total = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
  return { flows, irr: annualizeIrr(irr(flows), periodsPerYear), multiple: equityMultiple(flows), contributed: total(paidIn), received: total(paidOut) };
}

export function runWaterfall(inputs: WaterfallInputs): WaterfallResult {
  const { contributions, distributions, lpShare, prefRate, promoteTiers, periodsPerYear } = inputs;
  if (contributions.length !== distributions.length) throw new RangeError("Contributions and distributions must cover the same periods");
  if (lpShare < 0 || lpShare > 1) throw new RangeError("LP share must be between 0 and 1");
  if (prefRate < 0) throw new RangeError("Preferred return cannot be negative");
  if (!Number.isInteger(periodsPerYear) || periodsPerYear <= 0) throw new RangeError("Periods per year must be a whole number above zero");
  if (contributions.some((c) => c < 0) || distributions.some((d) => d < 0)) {
    throw new RangeError("Contributions and distributions cannot be negative. A capital call is a contribution.");
  }
  if (promoteTiers.length === 0 || promoteTiers[promoteTiers.length - 1]!.untilEquityIrr !== null) {
    throw new RangeError("The last promote tier must have no end (untilEquityIrr: null)");
  }
  let previousHurdle = prefRate;
  promoteTiers.forEach((tier, i) => {
    if (tier.promote < 0 || tier.promote >= 1) throw new RangeError("A promote must be at least 0% and below 100%");
    if (i < promoteTiers.length - 1) {
      if (tier.untilEquityIrr === null || tier.untilEquityIrr <= previousHurdle) {
        throw new RangeError("Promote tier hurdles must rise, and start above the preferred return");
      }
      previousHurdle = tier.untilEquityIrr;
    }
  });

  const prefPeriodRate = periodRate(prefRate, periodsPerYear);
  // For each tier with an end: the cash equity still needs to have earned that tier's IRR.
  const hurdleRates = promoteTiers.map((t) => (t.untilEquityIrr === null ? null : periodRate(t.untilEquityIrr, periodsPerYear)));
  const hurdleBalances = promoteTiers.map(() => 0);

  let capital = 0;
  let unpaidPref = 0;
  let totalPromote = 0;
  const periods: WaterfallPeriod[] = [];
  const lpFlows: number[] = [];
  const gpFlows: number[] = [];
  const dealFlows: number[] = [];

  for (let t = 0; t < contributions.length; t++) {
    if (t > 0) {
      unpaidPref += (capital + unpaidPref) * prefPeriodRate;
      hurdleRates.forEach((rate, k) => {
        if (rate !== null) hurdleBalances[k]! *= 1 + rate;
      });
    }
    const contribution = contributions[t]!;
    capital += contribution;
    hurdleBalances.forEach((_, k) => (hurdleBalances[k]! += contribution));

    let cash = distributions[t]!;
    const preferredReturnPaid = Math.min(cash, unpaidPref);
    unpaidPref -= preferredReturnPaid;
    cash -= preferredReturnPaid;
    const capitalReturned = Math.min(cash, capital);
    capital -= capitalReturned;
    cash -= capitalReturned;

    let toEquity = preferredReturnPaid + capitalReturned;
    hurdleBalances.forEach((_, k) => (hurdleBalances[k]! -= preferredReturnPaid + capitalReturned));

    const aboveHurdle = cash;
    let promote = 0;
    for (let k = 0; k < promoteTiers.length && cash > 0; k++) {
      const tier = promoteTiers[k]!;
      const equityShare = 1 - tier.promote;
      const tierCash = hurdleRates[k] === null ? cash : Math.min(cash, Math.max(0, hurdleBalances[k]!) / equityShare);
      const tierToEquity = tierCash * equityShare;
      promote += tierCash - tierToEquity;
      toEquity += tierToEquity;
      hurdleBalances.forEach((_, j) => (hurdleBalances[j]! -= tierToEquity));
      cash -= tierCash;
    }
    totalPromote += promote;

    const lpCash = toEquity * lpShare;
    const gpCash = toEquity * (1 - lpShare) + promote;
    periods.push({
      period: t,
      contribution,
      distribution: distributions[t]!,
      preferredReturnPaid,
      capitalReturned,
      aboveHurdle,
      promote,
      toEquity,
      lpCash,
      gpCash,
      unpaidPreferredReturn: unpaidPref,
      unreturnedCapital: capital,
    });
    lpFlows.push(lpCash - contribution * lpShare);
    gpFlows.push(gpCash - contribution * (1 - lpShare));
    dealFlows.push(distributions[t]! - contribution);
  }

  const lpIn = contributions.map((c) => c * lpShare);
  const gpIn = contributions.map((c) => c * (1 - lpShare));
  return {
    periods,
    lp: party(lpFlows, lpIn, periods.map((p) => p.lpCash), periodsPerYear),
    gp: party(gpFlows, gpIn, periods.map((p) => p.gpCash), periodsPerYear),
    deal: party(dealFlows, contributions, distributions, periodsPerYear),
    totalPromote,
  };
}
