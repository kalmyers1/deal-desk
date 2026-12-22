/**
 * The bank. It underwrites its OWN numbers from what it has been given
 * (the seller's statements) and from its own policy, never from the truth
 * and never from the borrower's projections (SPEC section 12).
 */
import { annualLoanConstant, sizeLoan } from "../engine";
import type { SizingResult } from "../engine";
import type { DocSection, GameDocument } from "../schema/documents";
import { figureValue } from "../schema/figures";
import type { ClaimView } from "./knowledge";

export interface BankTerms {
  readonly annualRate: number;
  readonly amortizationYears: number;
  readonly termYears: number;
  readonly maxLtv: number;
  readonly minDscr: number;
  readonly feeRate: number;
  readonly prepaymentByYear: readonly number[];
}

export function bankTerms(): BankTerms {
  return {
    annualRate: figureValue("slc.bank-loan.rate"),
    amortizationYears: figureValue("slc.bank-loan.amortization"),
    termYears: figureValue("slc.bank-loan.term"),
    maxLtv: figureValue("slc.bank-loan.max-ltv"),
    minDscr: figureValue("slc.bank-loan.min-dscr"),
    feeRate: figureValue("slc.bank-loan.origination-fee"),
    prepaymentByYear: [figureValue("slc.bank-loan.prepay-year1"), figureValue("slc.bank-loan.prepay-year2"), figureValue("slc.bank-loan.prepay-year3")],
  };
}

export function prepaymentRate(terms: BankTerms, monthsHeld: number): number {
  return terms.prepaymentByYear[Math.floor(monthsHeld / 12)] ?? 0;
}

export interface BankUnderwriting {
  readonly lines: readonly { readonly label: string; readonly amount: number; readonly basis: string }[];
  readonly noi: number;
}

/** The bank's NOI, built only from claims the bank holds. Returns null when it has not been given the statements. */
export function bankUnderwriting(claims: readonly ClaimView[], price: number, units: number): BankUnderwriting | null {
  const get = (subject: string): number | null => {
    const found = claims.find((c) => c.subject === subject);
    return found && typeof found.value === "number" ? found.value : null;
  };
  const collected = get("t12.income.rent");
  const rentRoll = get("rentroll.monthlyRentTotal");
  const other = get("t12.income.other");
  const insurance = get("t12.expense.insurance");
  const repairs = get("t12.expense.repairs");
  const utilities = get("t12.expense.utilities");
  const admin = get("t12.expense.admin");
  const management = get("t12.expense.management");
  if ([collected, rentRoll, other, insurance, repairs, utilities, admin, management].some((v) => v === null)) return null;

  const floor = figureValue("slc.bank-loan.underwriting-vacancy-floor");
  const rentRollLessFloor = rentRoll! * 12 * (1 - floor);
  const rent = Math.min(collected!, rentRollLessFloor);
  const income = rent + other!;
  const tax = price * figureValue("slc.small-mf.property-tax-rate");
  const fee = Math.max(management!, income * figureValue("slc.small-mf.management-fee"));
  const reserves = units * figureValue("slc.small-mf.reserve");
  const pct = (v: number) => `${(v * 100).toFixed(v * 100 % 1 === 0 ? 0 : 2)}%`;
  const lines = [
    { label: "Rent", amount: rent, basis: `The lesser of rent collected in the last 12 months and the rent roll less ${pct(floor)} vacancy` },
    { label: "Other income", amount: other!, basis: "Last 12 months" },
    { label: "Property tax", amount: -tax, basis: `${pct(figureValue("slc.small-mf.property-tax-rate"))} of the purchase price, not the current bill` },
    { label: "Insurance", amount: -insurance!, basis: "Last 12 months" },
    { label: "Repairs and maintenance", amount: -repairs!, basis: "Last 12 months" },
    { label: "Utilities", amount: -utilities!, basis: "Last 12 months" },
    { label: "Administrative", amount: -admin!, basis: "Last 12 months" },
    { label: "Management fee", amount: -fee, basis: `The greater of the fee paid and ${pct(figureValue("slc.small-mf.management-fee"))} of income` },
    { label: "Replacement reserve", amount: -reserves, basis: `$${figureValue("slc.small-mf.reserve")} a unit a year, deducted before coverage is tested` },
  ];
  return { lines, noi: lines.reduce((t, l) => t + l.amount, 0) };
}

export function sizeBankLoan(terms: BankTerms, bankNoi: number, value: number): SizingResult {
  return sizeLoan({
    lenderNoi: bankNoi,
    value,
    maxLtv: terms.maxLtv,
    minDscr: terms.minDscr,
    sizingRate: terms.annualRate,
    amortizationMonths: terms.amortizationYears * 12,
    // The research found no debt yield test at small banks, so it is switched off (a floor near zero never binds).
    minDebtYield: 1e-9,
  });
}

const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const pct = (v: number, d = 2) => `${(v * 100).toFixed(d)}%`;

function termsSection(terms: BankTerms): DocSection {
  return {
    heading: "Terms",
    paragraphs: [
      `Fixed rate of ${pct(terms.annualRate)} for ${terms.termYears} years. Payments are monthly, calculated over ${terms.amortizationYears} years on a 30/360 basis. The balance then outstanding is due at the end of year ${terms.termYears}.`,
      `Loan amount: the LESSER of (a) ${pct(terms.maxLtv, 0)} of the lesser of the purchase price and the appraised value, and (b) the amount at which the bank's own estimate of net operating income covers the yearly loan payments ${terms.minDscr.toFixed(2)} times.`,
      `Fee: ${pct(terms.feeRate, 1)} of the loan, paid at closing. Full personal guarantee. Prepayment charge of ${terms.prepaymentByYear.map((r) => pct(r, 0)).join(", ")} of the balance repaid in years 1 to ${terms.prepaymentByYear.length}, none afterwards.`,
      `Yearly payments on this loan come to ${pct(annualLoanConstant(terms.annualRate, terms.amortizationYears * 12))} of the amount borrowed.`,
      `The appraisal is ordered by the bank and paid for by you (${money(figureValue("slc.bank-loan.appraisal-fee"))}) when you apply. A commitment follows about ${figureValue("slc.bank-loan.commitment-days")} days after application.`,
    ],
    table: null,
  };
}

function underwritingSection(heading: string, uw: BankUnderwriting, sizing: SizingResult, valueLabel: string, terms: BankTerms): DocSection {
  return {
    heading,
    paragraphs: [
      `Limit (a), ${pct(terms.maxLtv, 0)} of ${valueLabel}: ${money(sizing.ltvLimit)}. Limit (b), coverage of ${terms.minDscr.toFixed(2)} times: ${money(sizing.dscrLimit)}. The lower limit applies.`,
    ],
    table: {
      caption: "The bank's estimate of net operating income",
      columns: ["Line", "Amount", "Basis"],
      rows: [...uw.lines.map((l) => [l.label, l.amount, l.basis]), ["Net operating income, bank's estimate", uw.noi, ""]],
    },
  };
}

export function quoteDocument(bankName: string, terms: BankTerms, uw: BankUnderwriting, askingPrice: number): GameDocument {
  const sizing = sizeBankLoan(terms, uw.noi, askingPrice);
  return {
    id: "loan-quote",
    title: "Loan quote",
    from: bankName,
    kind: "loan-quote",
    sections: [
      termsSection(terms),
      underwritingSection(`Indicative amount at the asking price of ${money(askingPrice)}`, uw, sizing, "the asking price", terms),
      {
        heading: "Not a commitment",
        paragraphs: [
          `On these figures the indicative loan is ${money(sizing.maxLoan)}. This is a quote, not a commitment. The amount will be set after application, on your contract price, the appraisal and our review of the property's statements.`,
        ],
        table: null,
      },
    ],
  };
}

export function commitmentDocument(bankName: string, terms: BankTerms, uw: BankUnderwriting, price: number, appraisal: number, requested: number): { document: GameDocument; amount: number; sizing: SizingResult } {
  const sizing = sizeBankLoan(terms, uw.noi, Math.min(price, appraisal));
  const amount = Math.floor(Math.min(requested, sizing.maxLoan) / 100) * 100;
  return {
    amount,
    sizing,
    document: {
      id: "loan-commitment",
      title: "Loan commitment and appraisal",
      from: bankName,
      kind: "loan-quote",
      sections: [
        {
          heading: "Appraisal",
          paragraphs: [`The appraiser's value is ${money(appraisal)} against a contract price of ${money(price)}. The bank lends against the lower of the two.`],
          table: null,
        },
        underwritingSection("How the amount was set", uw, sizing, "the lower of price and appraised value", terms),
        {
          heading: "Commitment",
          paragraphs: [
            `You asked for ${money(requested)}. The bank commits to lend ${money(amount)}.${amount < requested ? " This is less than you asked for. You will need to cover the difference in cash, renegotiate, or withdraw if your contract allows it." : ""}`,
          ],
          table: null,
        },
        termsSection(terms),
      ],
    },
  };
}
