/**
 * One lease model for all four asset types (DECISIONS D-001, D-016).
 *
 * A commercial property is a list of `Lease` records. Each lease has the same
 * four parts, and each asset type simply uses different settings of them:
 *
 *   rent        base rent, term, escalations, free rent        (all types)
 *   expenses    who pays operating expenses, and how much
 *                 "gross"      landlord pays everything
 *                 "nnn"        tenant pays its share, optionally capped   (industrial, retail)
 *                 "baseYear"   tenant pays its share above a stop          (office)
 *   percentageRent   a share of the tenant's sales above a breakpoint     (retail)
 *   coTenancy        a remedy while a named condition has failed           (retail)
 *
 * Multifamily is the exception by design: hundreds of short, near-identical
 * leases are modelled as a unit mix (src/engine/multifamily.ts), not one by
 * one. Both models produce monthly income lines that feed the same deal
 * projection, so nothing downstream knows which was used.
 *
 * Conventions:
 *  - Months are numbered from the start of the analysis (month 0). A lease may
 *    have started before it (negative startMonth).
 *  - Recoveries and percentage rent are annual calculations. They are worked
 *    out for each analysis year on that year's totals and spread evenly over
 *    the months the lease is in place. Stops and breakpoints are prorated for
 *    a part year. Estimates-then-reconciliation timing is not modelled.
 *  - Whether a co-tenancy condition has failed in a given month is an INPUT.
 *    The simulation decides it (an anchor closing, occupancy falling); the
 *    engine only applies the remedy.
 */
import { cappedRecoveries, rentSchedulePerSf } from "./lease";
import type { ExpenseCapMethod, RentTerms } from "./lease";

export type ExpenseStructure =
  | { readonly kind: "gross" }
  | {
      readonly kind: "nnn";
      /** Share of recoverable expenses this tenant pays, normally its SF / building SF. */
      readonly proRataShare: number;
      readonly adminFeeRate: number;
      /** A cap on yearly increases in what the tenant can be billed. Year 0 is the first analysis year of the lease. */
      readonly cap: { readonly rate: number; readonly method: ExpenseCapMethod } | null;
    }
  | {
      readonly kind: "baseYear";
      /** Building operating expenses per SF per year in the base year (or a negotiated expense stop). */
      readonly stopPerSfYear: number;
    };

export interface PercentageRentClause {
  readonly rate: number;
  /** Annual sales level above which percentage rent is due. "natural" = base rent / rate. */
  readonly breakpoint: number | "natural";
}

export type CoTenancyRemedy =
  /** While the condition has failed, base rent is this share of the scheduled amount. */
  | { readonly kind: "reducedRent"; readonly shareOfBaseRent: number }
  /** While the condition has failed, base rent is replaced by this share of the tenant's sales, with no breakpoint. */
  | { readonly kind: "percentageOfSalesOnly"; readonly rate: number };

export interface CoTenancyClause {
  /** In words, e.g. "Anchor A open and trading". Shown in lease abstracts. */
  readonly condition: string;
  readonly remedy: CoTenancyRemedy;
}

export interface Lease {
  readonly id: string;
  readonly tenantName: string;
  readonly sf: number;
  /** Month the lease began, counted from the start of the analysis. Negative if already running. */
  readonly startMonth: number;
  readonly rent: RentTerms;
  readonly expenses: ExpenseStructure;
  readonly percentageRent: PercentageRentClause | null;
  readonly coTenancy: CoTenancyClause | null;
}

export interface LeaseContext {
  /** Number of months to project. */
  readonly months: number;
  /** Building recoverable operating expenses for each month, total dollars. Used by NNN leases. */
  readonly monthlyRecoverableExpenses: readonly number[];
  /** Building rentable SF. Used to express expenses per SF for base-year leases. */
  readonly buildingSf: number;
  /** The tenant's sales for each month. Needed only for percentage rent or a sales-based co-tenancy remedy. */
  readonly monthlySales?: readonly number[];
  /** True for each month in which the co-tenancy condition has failed. */
  readonly coTenancyFailed?: readonly boolean[];
}

export interface LeaseProjection {
  /** True for each month the lease is in place. */
  readonly inPlace: readonly boolean[];
  readonly baseRent: readonly number[];
  readonly recoveries: readonly number[];
  readonly percentageRent: readonly number[];
  readonly total: readonly number[];
}

export function projectLease(lease: Lease, context: LeaseContext): LeaseProjection {
  const { months } = context;
  if (!(lease.sf > 0)) throw new RangeError("Lease SF must be greater than zero");
  if (!(context.buildingSf > 0)) throw new RangeError("Building SF must be greater than zero");
  const schedule = rentSchedulePerSf(lease.rent);
  const failed = (m: number) => lease.coTenancy !== null && (context.coTenancyFailed?.[m] ?? false);
  const salesAt = (m: number) => context.monthlySales?.[m] ?? 0;
  const expenseAt = (m: number) => context.monthlyRecoverableExpenses[m] ?? 0;

  const inPlace: boolean[] = [];
  const baseRent: number[] = [];
  for (let m = 0; m < months; m++) {
    const leaseMonth = m - lease.startMonth;
    const active = leaseMonth >= 0 && leaseMonth < lease.rent.termMonths;
    inPlace.push(active);
    let rent = active ? schedule[leaseMonth]! * lease.sf : 0;
    if (active && failed(m)) {
      const remedy = lease.coTenancy!.remedy;
      rent = remedy.kind === "reducedRent" ? rent * remedy.shareOfBaseRent : salesAt(m) * remedy.rate;
    }
    baseRent.push(rent);
  }

  const recoveries = new Array<number>(months).fill(0);
  const percentageRent = new Array<number>(months).fill(0);
  const annualizedActuals: number[] = []; // recoverable amount per lease year at a full-year rate, for caps

  for (let yearStart = 0; yearStart < months; yearStart += 12) {
    const yearMonths: number[] = [];
    for (let m = yearStart; m < Math.min(yearStart + 12, months); m++) if (inPlace[m]) yearMonths.push(m);
    if (yearMonths.length === 0) continue;
    const share = yearMonths.length / 12;

    // ---- expense recoveries
    let yearRecovery = 0;
    const expenses = lease.expenses;
    const yearExpense = yearMonths.reduce((total, m) => total + expenseAt(m), 0);
    if (expenses.kind === "nnn") {
      const actual = yearExpense * expenses.proRataShare;
      if (expenses.cap) {
        annualizedActuals.push(actual / share);
        const { billed } = cappedRecoveries({ actualByYear: annualizedActuals, capRate: expenses.cap.rate, method: expenses.cap.method });
        yearRecovery = billed[billed.length - 1]! * share * (1 + expenses.adminFeeRate);
      } else {
        yearRecovery = actual * (1 + expenses.adminFeeRate);
      }
    } else if (expenses.kind === "baseYear") {
      const expensePerSf = yearExpense / context.buildingSf;
      yearRecovery = Math.max(0, expensePerSf - expenses.stopPerSfYear * share) * lease.sf;
    }

    // ---- percentage rent, on the months in which ordinary rent applies
    const clause = lease.percentageRent;
    if (clause) {
      const normalMonths = yearMonths.filter((m) => !(failed(m) && lease.coTenancy!.remedy.kind === "percentageOfSalesOnly"));
      if (normalMonths.length > 0) {
        const sales = normalMonths.reduce((total, m) => total + salesAt(m), 0);
        const scheduledRent = normalMonths.reduce((total, m) => total + schedule[m - lease.startMonth]! * lease.sf, 0);
        const breakpoint = clause.breakpoint === "natural" ? scheduledRent / clause.rate : clause.breakpoint * (normalMonths.length / 12);
        const yearPercentage = Math.max(0, sales - breakpoint) * clause.rate;
        for (const m of normalMonths) percentageRent[m] = yearPercentage / normalMonths.length;
      }
    }
    for (const m of yearMonths) recoveries[m] = yearRecovery / yearMonths.length;
  }

  const total = baseRent.map((rent, m) => rent + recoveries[m]! + percentageRent[m]!);
  return { inPlace, baseRent, recoveries, percentageRent, total };
}
