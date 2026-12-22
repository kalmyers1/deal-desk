/** A scripted player, for tests. It plays the Phase 2 deal from teaser to sale through the public game API. */
import { underwrite } from "../../src/engine";
import { act, newSession, view } from "../../src/game";
import type { Action, OfferTerms, Session, Submission } from "../../src/game";
import { toUnderwritingInputs } from "../../src/game/submission";

export const ANSWER = "I checked this against the trailing 12 months and the rent roll, and I am relying on 104,020 of collected income.";

export function baseSubmission(overrides: Record<string, number | string> = {}): Record<string, number | string | null> {
  return {
    timing: "annual",
    purchasePrice: 1_100_000,
    closingCosts: 27_000,
    holdYears: 5,
    exitCapRate: 0.06,
    sellingCostRate: 0.03,
    marketRent1BR: 1250,
    marketRent2BR: 1600,
    rentGrowthY2: 0.01,
    rentGrowthY3: 0.01,
    rentGrowthY4: 0.01,
    rentGrowthY5: 0.01,
    rentGrowthY6: 0.01,
    lossToLeaseRate: 0.028,
    vacancyRate: 0.06,
    badDebtRate: 0.01,
    concessionsRate: 0,
    otherIncomePerUnitMonth: 15,
    insuranceY1: 6090,
    repairsY1: 8400,
    utilitiesY1: 8400,
    adminY1: 2800,
    expenseGrowth: 0.04,
    managementFeeRate: 0.08,
    propertyTaxY1: 5300,
    propertyTaxY2: 5600,
    propertyTaxY3: 5700,
    propertyTaxY4: 5800,
    propertyTaxY5: 5900,
    propertyTaxY6: 6000,
    reservesPerUnitYear: 300,
    oneTimeCapitalY1: 8000,
    oneTimeCapitalY2: 4200,
    oneTimeCapitalY3: 0,
    oneTimeCapitalY4: 0,
    oneTimeCapitalY5: 0,
    loanAmount: 560_000,
    interestRate: 0.0725,
    amortizationYears: 25,
    interestOnlyMonths: 0,
    loanFeeRate: 0.01,
    prepaymentCostRate: 0,
    reasonsForBuying: "A small building at a fair price that I can understand completely.",
    whatWouldProveMeWrong: "Rents falling or the exit cap rate rising above 6.5 percent.",
    ...overrides,
  };
}

const MIX = [
  { name: "1BR" as const, units: 5, averageSf: 646 },
  { name: "2BR" as const, units: 2, averageSf: 897.5 },
];

/** Adds the "Your results" a correct model would report, taken from the engine. */
export function withCorrectResults(submission: Record<string, number | string | null>): Submission {
  const inputs = toUnderwritingInputs(submission, MIX);
  const r = underwrite(inputs);
  const rate = (x: typeof r.unleveredIrr) => (x.irr.kind === "unique" ? x.irr.rate : null);
  return {
    ...submission,
    out_noiYear1: r.noiByYear[0]!,
    out_salePrice: r.deal.sale.grossPrice,
    out_unleveredIrr: rate(r.unleveredIrr),
    out_leveredIrr: inputs.loan ? rate(r.leveredIrr) : null,
    out_equityMultiple: r.leveredMultiple,
    out_dscrYear1: r.dscrByYear[0] ?? null,
  };
}

export const baseTerms = (overrides: Partial<OfferTerms> = {}): OfferTerms => ({
  price: 1_100_000,
  earnestMoney: 33_000,
  diligenceDays: 30,
  financingContingency: true,
  closingDays: 60,
  asIs: false,
  sellerCredit: 0,
  ...overrides,
});

export function doAll(session: Session, actions: readonly Action[]): Session {
  let s = session;
  for (const a of actions) s = act(s, a);
  return s;
}

export function answerCommittee(session: Session): Session {
  let s = session;
  for (let i = 0; i < 2; i++) {
    const committee = view(s).committee;
    if (!committee || committee.complete) break;
    s = act(s, { type: "answerCommittee", answers: Object.fromEntries(committee.items.map((q) => [q.id, ANSWER])) });
  }
  return s;
}

export interface PlayOptions {
  readonly seed?: string;
  readonly submission?: Record<string, number | string>;
  readonly terms?: Partial<OfferTerms>;
  readonly diligence?: boolean;
  readonly loan?: number;
  readonly retrade?: boolean;
  /** Months of ownership posted before listing for sale. */
  readonly listAtMonth?: number;
}

/** Teaser to contract. Returns the session and every action taken. */
export function playToContract(options: PlayOptions = {}): Session {
  let s = newSession(options.seed ?? "test-seed");
  s = doAll(s, [{ type: "signConfidentiality" }, { type: "tour" }, { type: "callAssessor" }, { type: "requestLoanQuote" }, { type: "advance", to: "event" }, { type: "advance", to: "event" }]);
  s = act(s, { type: "submitUnderwriting", route: "excel", submission: withCorrectResults(baseSubmission(options.submission)) });
  s = answerCommittee(s);
  s = act(s, { type: "submitOffer", terms: baseTerms(options.terms) });
  return s;
}

export function playToClosing(options: PlayOptions = {}): Session {
  let s = playToContract(options);
  if (!view(s).contract) throw new Error("The scripted offer was not accepted");
  if (options.diligence ?? true) {
    for (const item of ["title-survey", "phase-1", "condition-report", "zoning-report", "lease-audit", "insurance-quote"] as const) s = act(s, { type: "orderDiligence", item });
  }
  const loan = options.loan ?? 560_000;
  if (loan > 0) s = act(s, { type: "applyForLoan", amount: loan });
  for (let guard = 0; guard < 40 && view(s).blockers.length === 0; guard++) s = act(s, { type: "advance", to: "event" });
  if ((options.retrade ?? true) && (options.diligence ?? true)) s = act(s, { type: "requestPriceReduction", amount: 11_950, findings: ["non-paying-unit", "water-heaters"] });
  if (!view(s).contract!.contingencyWaived) s = act(s, { type: "waiveContingency" });
  for (let guard = 0; guard < 40 && view(s).blockers.length === 0; guard++) s = act(s, { type: "advance", to: "event" });
  return act(s, { type: "close" });
}

export function playToSale(options: PlayOptions = {}): Session {
  let s = playToClosing(options);
  const listAt = options.listAtMonth ?? 34;
  for (let guard = 0; guard < 200; guard++) {
    const v = view(s);
    if (v.outcome) break;
    if (v.owned && !v.owned.saleClosesOn && (v.owned.monthsOwned >= listAt || v.blockers.length > 0)) {
      s = act(s, { type: v.blockers.some((b) => b.includes("out of cash")) ? "forcedSale" : "sell" });
      continue;
    }
    s = act(s, { type: "advance", to: "month" });
  }
  return s;
}
