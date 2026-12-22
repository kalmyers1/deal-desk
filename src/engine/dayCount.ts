/**
 * Interest day-count rules.
 *
 * 30/360: every month counts as 30 days and the year as 360, so each monthly
 * payment carries exactly one twelfth of the annual rate. The default for
 * fixed-rate loans (SPEC section 17).
 *
 * actual/360: interest accrues on the real number of days in the period over
 * a 360-day year, so a full calendar year carries 365/360 of the stated rate.
 */
import { dateParts, daysBetween } from "./calendarDate";
import type { CalendarDate } from "./calendarDate";

export type DayCount = "30/360" | "actual/360";

/** Days between two dates on the 30/360 (US, bond basis) rule. */
export function days30_360(from: CalendarDate, to: CalendarDate): number {
  const a = dateParts(from);
  const b = dateParts(to);
  const d1 = Math.min(a.day, 30);
  const d2 = b.day === 31 && d1 === 30 ? 30 : b.day;
  return (b.year - a.year) * 360 + (b.month - a.month) * 30 + (d2 - d1);
}

/** The share of a year's interest that accrues between two dates. */
export function yearFraction(basis: DayCount, from: CalendarDate, to: CalendarDate): number {
  return basis === "30/360" ? days30_360(from, to) / 360 : daysBetween(from, to) / 360;
}
