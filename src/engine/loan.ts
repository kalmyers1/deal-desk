/**
 * Loans: level payments, balances and full schedules.
 *
 * Conventions (SPEC section 17):
 *  - Payments are monthly and in arrears.
 *  - The level payment is always computed on a 30/360 basis (one twelfth of
 *    the annual rate per month).
 *  - On an actual/360 loan the payment is the same level amount, but interest
 *    accrues on actual days. Slightly less principal is repaid each month, so
 *    the balance at maturity is higher than on a 30/360 loan.
 */
import { addMonths } from "./calendarDate";
import type { CalendarDate } from "./calendarDate";
import { yearFraction } from "./dayCount";
import type { DayCount } from "./dayCount";

function requirePositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be greater than zero (got ${value})`);
}
function requireNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be zero or more (got ${value})`);
}

const NEGLIGIBLE_RATE = 1e-14;

/** Level monthly payment that repays `principal` over `amortizationMonths`. */
export function levelPayment(principal: number, annualRate: number, amortizationMonths: number): number {
  requireNonNegative("Principal", principal);
  requireNonNegative("Rate", annualRate);
  if (!Number.isInteger(amortizationMonths) || amortizationMonths <= 0) {
    throw new RangeError(`Amortization must be a whole number of months above zero (got ${amortizationMonths})`);
  }
  const i = annualRate / 12;
  // A rate too small to register in ordinary arithmetic is treated as zero.
  if (i < NEGLIGIBLE_RATE) return principal / amortizationMonths;
  // -expm1(-n * log1p(i)) is 1 - (1 + i)^-n, computed so that it stays accurate when the rate is tiny.
  return (principal * i) / -Math.expm1(-amortizationMonths * Math.log1p(i));
}

/** Balance after a number of level payments, 30/360, no interest-only period. */
export function balanceAfterPayments(principal: number, annualRate: number, amortizationMonths: number, paymentsMade: number): number {
  if (!Number.isInteger(paymentsMade) || paymentsMade < 0) throw new RangeError("Payments made must be a whole number, zero or more");
  const n = Math.min(paymentsMade, amortizationMonths);
  const i = annualRate / 12;
  const payment = levelPayment(principal, annualRate, amortizationMonths);
  if (i < NEGLIGIBLE_RATE) return Math.max(0, principal - payment * n);
  const growthLessOne = Math.expm1(n * Math.log1p(i)); // (1 + i)^n - 1, accurate for tiny rates
  return Math.max(0, principal * (1 + growthLessOne) - (payment * growthLessOne) / i);
}

/** Annual debt service per dollar borrowed. Interest-only when amortizationMonths is 0. */
export function annualLoanConstant(annualRate: number, amortizationMonths: number): number {
  return amortizationMonths === 0 ? annualRate : 12 * levelPayment(1, annualRate, amortizationMonths);
}

export interface LoanTerms {
  readonly principal: number;
  readonly annualRate: number;
  /** Months over which the loan would fully repay. 0 means interest-only for the whole term. */
  readonly amortizationMonths: number;
  /** Months until the loan is due. The balance then outstanding is the balloon. */
  readonly termMonths: number;
  /** Months at the start during which only interest is paid. Amortization starts afterwards. */
  readonly interestOnlyMonths: number;
  readonly dayCount: DayCount;
  /** Needed for actual/360, where the calendar matters. Payment 1 falls one month after this date. */
  readonly startDate: CalendarDate | null;
}

export interface LoanPeriod {
  /** 1 for the first payment. */
  readonly month: number;
  readonly payment: number;
  readonly interest: number;
  readonly principal: number;
  readonly endingBalance: number;
}

export interface LoanSchedule {
  readonly periods: readonly LoanPeriod[];
  /** Level payment once amortization starts. Equal to interest when the loan never amortizes. */
  readonly amortizingPayment: number | null;
  /** Balance outstanding after the last scheduled payment. */
  readonly balloon: number;
  readonly totalInterest: number;
}

export function buildLoanSchedule(terms: LoanTerms): LoanSchedule {
  const { principal, annualRate, amortizationMonths, termMonths, interestOnlyMonths, dayCount, startDate } = terms;
  requirePositive("Principal", principal);
  requireNonNegative("Rate", annualRate);
  for (const [name, value] of [["Term", termMonths], ["Amortization", amortizationMonths], ["Interest-only period", interestOnlyMonths]] as const) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError(`${name} must be a whole number of months, zero or more`);
  }
  if (termMonths === 0) throw new RangeError("Term must be at least one month");
  if (dayCount === "actual/360" && startDate === null) throw new RangeError("An actual/360 loan needs a start date");

  const amortizingPayment = amortizationMonths === 0 ? null : levelPayment(principal, annualRate, amortizationMonths);
  const periods: LoanPeriod[] = [];
  let balance = principal;
  let totalInterest = 0;

  for (let month = 1; month <= termMonths; month++) {
    const fraction =
      dayCount === "30/360" || startDate === null
        ? 1 / 12
        : yearFraction(dayCount, addMonths(startDate, month - 1), addMonths(startDate, month));
    const interest = balance * annualRate * fraction;
    const interestOnly = amortizingPayment === null || month <= interestOnlyMonths;
    let principalPaid = interestOnly ? 0 : amortizingPayment - interest;
    if (principalPaid > balance) principalPaid = balance; // final payment of a fully amortizing loan
    if (principalPaid < 0) principalPaid = 0; // a long actual/360 month never adds to the balance
    const payment = interest + principalPaid;
    balance -= principalPaid;
    if (balance < 1e-6) balance = 0;
    totalInterest += interest;
    periods.push({ month, payment, interest, principal: principalPaid, endingBalance: balance });
  }

  return { periods, amortizingPayment, balloon: balance, totalInterest };
}
