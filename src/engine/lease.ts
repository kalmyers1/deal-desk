/**
 * Lease arithmetic shared by every asset type (DECISIONS D-001).
 *
 * UNITS. Rents here are per square foot per YEAR unless a name says
 * otherwise. Salt Lake industrial rent is usually quoted per SF per MONTH:
 * convert with `monthlyToAnnualRent` before using these functions.
 */

export function monthlyToAnnualRent(rentPerSfMonth: number): number {
  return rentPerSfMonth * 12;
}
export function annualToMonthlyRent(rentPerSfYear: number): number {
  return rentPerSfYear / 12;
}

export interface RentTerms {
  /** Face rent in the first lease year, per SF per year. */
  readonly baseRentPerSfYear: number;
  readonly termMonths: number;
  /** Increase applied at the start of each lease year after the first. */
  readonly annualEscalation: number;
  /** Months at the start of the lease with no rent. They count toward the term and the escalation dates. */
  readonly freeRentMonths: number;
}

/** Rent actually paid in each month of the lease, per SF. */
export function rentSchedulePerSf(terms: RentTerms): number[] {
  const { baseRentPerSfYear, termMonths, annualEscalation, freeRentMonths } = terms;
  if (!Number.isInteger(termMonths) || termMonths <= 0) throw new RangeError("Lease term must be a whole number of months above zero");
  if (!Number.isInteger(freeRentMonths) || freeRentMonths < 0 || freeRentMonths > termMonths) {
    throw new RangeError("Free rent must be a whole number of months within the term");
  }
  const months: number[] = [];
  for (let m = 0; m < termMonths; m++) {
    const leaseYear = Math.floor(m / 12);
    months.push(m < freeRentMonths ? 0 : (baseRentPerSfYear / 12) * (1 + annualEscalation) ** leaseYear);
  }
  return months;
}

export interface NetEffectiveRentInputs extends RentTerms {
  readonly tenantImprovementsPerSf: number;
  /** Leasing commission as a share of rent actually paid. */
  readonly commissionRate: number;
}

export interface NetEffectiveRent {
  readonly rentPaidPerSf: number;
  readonly commissionPerSf: number;
  readonly tenantImprovementsPerSf: number;
  /** (Rent paid - commission - improvements) / lease years. Undiscounted. */
  readonly netEffectiveRentPerSfYear: number;
}

/** Undiscounted net effective rent: what the landlord keeps per SF per year over the term. */
export function netEffectiveRent(inputs: NetEffectiveRentInputs): NetEffectiveRent {
  const rentPaidPerSf = rentSchedulePerSf(inputs).reduce((a, b) => a + b, 0);
  const commissionPerSf = rentPaidPerSf * inputs.commissionRate;
  const net = rentPaidPerSf - commissionPerSf - inputs.tenantImprovementsPerSf;
  return {
    rentPaidPerSf,
    commissionPerSf,
    tenantImprovementsPerSf: inputs.tenantImprovementsPerSf,
    netEffectiveRentPerSfYear: net / (inputs.termMonths / 12),
  };
}

/**
 * Full-service lease with a base-year stop: the tenant pays its share of
 * operating expenses ABOVE what they were in the base year. If expenses fall
 * below the base year the tenant pays nothing extra and gets nothing back.
 */
export function baseYearRecovery(inputs: { tenantSf: number; baseYearExpensePerSf: number; currentExpensePerSf: number }): number {
  return Math.max(0, inputs.currentExpensePerSf - inputs.baseYearExpensePerSf) * inputs.tenantSf;
}

/** NNN lease: the tenant pays its pro rata share of recoverable expenses, plus any administrative fee. */
export function nnnRecovery(inputs: { recoverableExpenses: number; proRataShare: number; adminFeeRate?: number }): number {
  if (inputs.proRataShare < 0 || inputs.proRataShare > 1) throw new RangeError("Pro rata share must be between 0 and 1");
  return inputs.recoverableExpenses * inputs.proRataShare * (1 + (inputs.adminFeeRate ?? 0));
}

export type ExpenseCapMethod =
  /** Each year's bill may not exceed LAST YEAR'S BILL plus the cap. Unused room is lost. */
  | "year-over-year"
  /** Each year's bill may not exceed the FIRST YEAR'S amount grown by the cap, compounded. Unused room carries forward. */
  | "cumulative";

/**
 * Tenant expense caps: what the landlord can bill each year when increases
 * are capped. Year 0 is the first year and is billed in full. The landlord
 * absorbs the difference between actual and billed ("leakage").
 */
export function cappedRecoveries(inputs: { actualByYear: readonly number[]; capRate: number; method: ExpenseCapMethod }): { billed: number[]; leakage: number[] } {
  const { actualByYear, capRate, method } = inputs;
  if (capRate < 0) throw new RangeError("Cap rate cannot be negative");
  const billed: number[] = [];
  actualByYear.forEach((actual, year) => {
    if (year === 0) billed.push(actual);
    else {
      const ceiling = method === "cumulative" ? actualByYear[0]! * (1 + capRate) ** year : billed[year - 1]! * (1 + capRate);
      billed.push(Math.min(actual, ceiling));
    }
  });
  return { billed, leakage: actualByYear.map((actual, i) => actual - billed[i]!) };
}

/** The sales level at which percentage rent starts when no breakpoint is negotiated: base rent / rate. */
export function naturalBreakpoint(baseRent: number, rate: number): number {
  if (!(rate > 0)) throw new RangeError("Percentage rent rate must be greater than zero");
  return baseRent / rate;
}

/** Percentage rent: the rate applied to sales above the breakpoint. Annual figures. */
export function percentageRent(inputs: { baseRent: number; rate: number; sales: number; breakpoint?: number }): number {
  const breakpoint = inputs.breakpoint ?? naturalBreakpoint(inputs.baseRent, inputs.rate);
  return Math.max(0, inputs.sales - breakpoint) * inputs.rate;
}
