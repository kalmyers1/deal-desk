/**
 * The investment committee (SPEC section 10): a skeptical colleague who asks
 * three to five questions about the riskiest parts of a submission before a
 * binding offer.
 *
 * Rules it follows:
 *  - It uses ONLY what the player has been told (his claims) and his own numbers.
 *  - It asks. It never says what the right answer is.
 *  - It pushes once on a thin answer. It does not veto in Stage 1.
 */
import { annualLoanConstant } from "../engine";
import type { UnderwritingInputs, UnderwritingResult } from "../engine";
import { tuningNumber } from "../schema/figures";
import type { ClaimView } from "./knowledge";

export interface CommitteeQuestion {
  readonly id: string;
  readonly text: string;
}

const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const pct = (v: number, d = 2) => `${(v * 100).toFixed(d)}%`;

export function committeeQuestions(inputs: UnderwritingInputs, result: UnderwritingResult, claims: readonly ClaimView[], toured: boolean): CommitteeQuestion[] {
  const get = (subject: string): number | null => {
    const found = claims.find((c) => c.subject === subject);
    return found && typeof found.value === "number" ? found.value : null;
  };
  const candidates: (CommitteeQuestion & { weight: number })[] = [];
  const add = (id: string, weight: number, text: string) => candidates.push({ id, weight, text });

  const loan = inputs.loan;
  if (loan) {
    const constant = annualLoanConstant(loan.annualRate, Math.round(loan.amortizationYears * 12));
    if (constant > result.goingInCapRate) {
      add("leverage", 9, `Each year your loan costs ${pct(constant)} of what you borrow, and the property earns ${pct(result.goingInCapRate)} on your price in year 1. What does borrowing do to your return here, and why borrow?`);
    }
    const dscr = result.dscrByYear[0];
    if (dscr !== null && dscr !== undefined && dscr < 1.3) {
      add("coverage", 7, `In year 1 your NOI covers the loan payments ${dscr.toFixed(2)} times. What has to go wrong before you are paying the bank out of your own pocket?`);
    }
  }

  const bill = get("taxbill.amount");
  const assessed = get("taxbill.assessedValue");
  const taxYearOne = result.incomeByYear[0]!.propertyTax;
  if (bill !== null && assessed !== null) {
    add("tax", 8, `You show property tax of ${money(taxYearOne)} in year 1 and ${money(result.incomeByYear[Math.min(1, result.incomeByYear.length - 1)]!.propertyTax)} in year 2. The current bill is ${money(bill)} on an assessor's value of ${money(assessed)}, and you plan to pay ${money(inputs.purchasePrice)}. What are your tax figures based on?`);
  }

  const collected = get("t12.income.rent");
  const rentRoll = get("rentroll.monthlyRentTotal");
  if (collected !== null && rentRoll !== null) {
    const yearOne = result.incomeByYear[0]!;
    const netRent = yearOne.grossPotentialRent - yearOne.lossToLease - yearOne.vacancy - yearOne.concessions - yearOne.badDebt;
    add("collections", 8, `You expect to collect ${money(netRent)} of rent in year 1. The rent roll adds up to ${money(rentRoll * 12)} a year and the seller's statement shows ${money(collected)} collected in the last 12 months. How do those three numbers fit together?`);
  }

  if (inputs.exitCapRate <= result.goingInCapRate + 0.0005) {
    add("exit", 6, `You buy at a ${pct(result.goingInCapRate)} cap rate and sell at ${pct(inputs.exitCapRate)}, when the building is ${inputs.holdYears} years older. Why would the next buyer accept the same or a lower yield than you did?`);
  } else {
    add("exit", 3, `You sell at a ${pct(inputs.exitCapRate)} cap rate. What is that based on, and what does your return look like half a point higher?`);
  }

  const growth = Array.isArray(inputs.income.marketRentGrowth) ? inputs.income.marketRentGrowth.slice(0, inputs.holdYears) : [];
  const averageGrowth = growth.length ? growth.reduce((t: number, g: number) => t + g, 0) / growth.length : 0;
  add("rent-growth", averageGrowth > 0.03 ? 7 : 4, `You grow rents by an average of ${pct(averageGrowth)} a year and expenses by ${pct(typeof inputs.income.expenseGrowth === "number" ? inputs.income.expenseGrowth : 0)}. What evidence have you seen for each, and how old is it?`);

  if (!toured) add("tour", 5, "You have not walked the property. What are you relying on for its condition?");

  candidates.sort((a, b) => b.weight - a.weight);
  const max = tuningNumber("committee.maxQuestions");
  const min = tuningNumber("committee.minQuestions");
  return candidates.slice(0, Math.max(min, Math.min(max, candidates.length))).map(({ id, text }) => ({ id, text }));
}

/** A thin answer: very short, or with no number in it. The committee asks once more, then lets it stand. */
export function isThinAnswer(answer: string): boolean {
  const trimmed = answer.trim();
  return trimmed.length < 40 || !/\d/.test(trimmed);
}
