/**
 * The cash ledger. Every dollar that moves is one entry: dated, categorized,
 * tied to a deal where there is one, in whole cents (DECISIONS D-011).
 *
 * Balances are never stored. They are always the sum of the entries, so the
 * books cannot drift from the history.
 *
 * Two accounts: the player's own cash, and escrow (earnest money held by the
 * title company, which is the player's money but committed).
 */
import type { CalendarDate } from "../engine/calendarDate";
import { toCents } from "../engine/money";

export type Account = "cash" | "escrow";

export const LEDGER_CATEGORIES = [
  "Opening balance",
  "Overhead",
  "Due diligence",
  "Loan application",
  "Earnest money",
  "Purchase price",
  "Seller credit",
  "Closing costs",
  "Loan fee",
  "Loan proceeds",
  "Rent and other income",
  "Operating expenses",
  "Property tax",
  "Management fee",
  "Capital spending",
  "Loan interest",
  "Loan principal",
  "Sale price",
  "Selling costs",
  "Loan payoff",
  "Prepayment charge",
] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

export interface LedgerEntry {
  readonly seq: number;
  readonly date: CalendarDate;
  readonly account: Account;
  readonly category: LedgerCategory;
  /** Null for money that belongs to no deal, such as overhead. */
  readonly dealId: string | null;
  /** Month of ownership the entry belongs to, counted from 0. Null for anything else. */
  readonly ownershipMonth: number | null;
  readonly memo: string;
  /** Positive is money in, negative is money out. */
  readonly cents: number;
}

export type Ledger = readonly LedgerEntry[];

export interface Posting {
  readonly account?: Account;
  readonly category: LedgerCategory;
  readonly dealId: string | null;
  readonly ownershipMonth?: number | null;
  readonly memo: string;
  /** Dollars. Rounded to whole cents on entry. */
  readonly amount: number;
}

export function post(ledger: Ledger, date: CalendarDate, postings: readonly Posting[]): Ledger {
  const next = [...ledger];
  for (const p of postings) {
    const cents = toCents(p.amount);
    if (cents === 0) continue;
    next.push({
      seq: next.length + 1,
      date,
      account: p.account ?? "cash",
      category: p.category,
      dealId: p.dealId,
      ownershipMonth: p.ownershipMonth ?? null,
      memo: p.memo,
      cents,
    });
  }
  return next;
}

export function balanceCents(ledger: Ledger, account: Account): number {
  let total = 0;
  for (const entry of ledger) if (entry.account === account) total += entry.cents;
  return total;
}

export function totalsByCategory(ledger: Ledger, filter: (entry: LedgerEntry) => boolean = () => true): Map<LedgerCategory, number> {
  const totals = new Map<LedgerCategory, number>();
  for (const entry of ledger) if (filter(entry)) totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.cents);
  return totals;
}
