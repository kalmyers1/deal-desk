/**
 * The rules of the Phase 2 game: one pure function, `applyAction`, that takes
 * a state and an action and returns the next state. Nothing here reads a
 * clock or an unseeded random number, so the same seed and the same actions
 * always give the same game.
 *
 * Money only ever moves by posting to the ledger.
 *
 * STATED LIMITS of Phase 2 (each is a simplification, not a hidden shortcut):
 *  - The seller answers the same day. Rival buyers arrive in Phase 3.
 *  - The loan rate does not move between the quote and closing.
 *  - Operations and loan payments start on the first of the month after
 *    closing. Rent and interest for the days in between are ignored on both
 *    sides, and there are no tax or rent prorations at closing.
 *  - Property tax is paid evenly through the year.
 *  - The replacement reserve is treated as money actually spent each month on
 *    routine replacements.
 *  - There is no refinancing, so the property must be sold before the loan
 *    falls due. The buyer at sale pays the market price: the player does not
 *    yet negotiate his own sale.
 *  - Attention (hours per week) is not modelled.
 */
import { addDays, addMonths, buildLoanSchedule, compareDates, dateParts, firstOfMonth, parseDate, underwrite } from "../engine";
import type { CalendarDate, LoanSchedule } from "../engine";
import { figureValue, tuning, tuningNumber } from "../schema/figures";
import type { Claim } from "../sim/claims";
import { actualMonths, appraisedValue, loadFirstDeal, marketValueAt } from "../sim/firstDeal";
import type { ActualMonth, DealTruth } from "../sim/firstDeal";
import { buildDocument } from "../sim/firstDealDocuments";
import type { DocumentId } from "../sim/firstDealDocuments";
import { PATH_YEARS, simulatedPath } from "../sim/market";
import type { MarketPath } from "../sim/market";
import { respondToOffer, respondToRetrade } from "../sim/seller";
import type { OfferTerms } from "../sim/seller";
import type { GameDocument } from "../schema/documents";
import { committeeQuestions, isThinAnswer } from "./committee";
import { buildPropertyView, emptyKnowledge, learn, PLAYER } from "./knowledge";
import type { ActorId, ClaimView, KnowledgeStore } from "./knowledge";
import { bankTerms, bankUnderwriting, commitmentDocument, prepaymentRate, quoteDocument } from "./lender";
import { balanceCents, post } from "./ledger";
import type { Posting } from "./ledger";
import { checkModel, reportedOutputs } from "./modelCheck";
import { DILIGENCE_ITEMS, RuleError } from "./state";
import type { Action, Committee, Contract, GameState, HeldDocument, Pending, UnderwritingVersion } from "./state";
import { toUnderwritingInputs, validateSubmission } from "./submission";
import type { UnitMix } from "./submission";

export const BANK = "bank" as ActorId;
const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

// ---------------------------------------------------------------- the world

interface World {
  readonly truth: DealTruth;
  readonly path: MarketPath;
  readonly months: readonly ActualMonth[];
}
const worlds = new Map<string, World>();

/** Truth for a seed. Game rules may look; views and screens may not. */
export function world(seed: string): World {
  let w = worlds.get(seed);
  if (!w) {
    const truth = loadFirstDeal();
    const path = simulatedPath(seed);
    w = { truth, path, months: actualMonths(truth, path, PATH_YEARS * 12) };
    worlds.set(seed, w);
  }
  return w;
}

export const LOAN_TERM_MONTHS = () => bankTerms().termYears * 12;
/** Months before the loan falls due at which the game insists on a sale. */
const SALE_LEAD_MONTHS = 3;

const schedules = new Map<number, LoanSchedule>();
export function loanSchedule(amount: number): LoanSchedule {
  let s = schedules.get(amount);
  if (!s) {
    const terms = bankTerms();
    s = buildLoanSchedule({
      principal: amount,
      annualRate: terms.annualRate,
      amortizationMonths: terms.amortizationYears * 12,
      termMonths: terms.termYears * 12 + 12,
      interestOnlyMonths: 0,
      dayCount: "30/360",
      startDate: null,
    });
    schedules.set(amount, s);
  }
  return s;
}

export function loanBalanceAfter(amount: number, payments: number): number {
  if (amount <= 0) return 0;
  return payments <= 0 ? amount : loanSchedule(amount).periods[payments - 1]!.endingBalance;
}

// ---------------------------------------------------------------- helpers

export function newGame(seed: string): GameState {
  const start = parseDate(String(tuning("start.date")));
  const { truth } = world(seed);
  let state: GameState = {
    seed,
    date: start,
    ledger: post([], start, [{ category: "Opening balance", dealId: null, memo: "Starting cash", amount: tuningNumber("start.cash") }]),
    knowledge: emptyKnowledge,
    documents: [],
    journal: [],
    pending: [],
    settings: { inGameModel: false },
    confidentialitySigned: false,
    toured: false,
    assessorCalled: false,
    underwriting: [],
    committee: null,
    offers: [],
    lockedRecords: [],
    contract: null,
    loan: { quoteRequested: false, application: null, commitment: null },
    diligenceOrdered: [],
    unsupportedRetrades: 0,
    owned: null,
    sale: null,
    shortfall: false,
    outcome: null,
  };
  state = deliver(state, "teaser");
  return note(state, `A broker has listed ${truth.file.name}. The teaser is in your documents.`);
}

function note(state: GameState, text: string): GameState {
  return { ...state, journal: [...state.journal, { date: state.date, text }] };
}

export const cash = (state: GameState): number => balanceCents(state.ledger, "cash") / 100;
export const escrow = (state: GameState): number => balanceCents(state.ledger, "escrow") / 100;

function pay(state: GameState, postings: readonly Posting[]): GameState {
  return { ...state, ledger: post(state.ledger, state.date, postings) };
}

function requireCash(state: GameState, amount: number, what: string): void {
  if (cash(state) < amount) throw new RuleError(`You need ${money(amount)} for ${what} and have ${money(cash(state))} available.`);
}

function learnAll(store: KnowledgeStore, actor: ActorId, claims: readonly Claim[], date: CalendarDate): KnowledgeStore {
  let next = store;
  for (const claim of claims) next = learn(next, actor, claim, date);
  return next;
}

function holdDocument(state: GameState, document: GameDocument, findings: readonly string[] = []): GameState {
  const held: HeldDocument = { document, receivedOn: state.date, findings };
  return { ...state, documents: [...state.documents.filter((d) => d.document.id !== document.id), held] };
}

function deliver(state: GameState, id: DocumentId): GameState {
  const { truth } = world(state.seed);
  const bundle = buildDocument(truth, id, state.date);
  const next = holdDocument(state, bundle.document, bundle.findings);
  return { ...next, knowledge: learnAll(next.knowledge, PLAYER, bundle.claims, state.date) };
}

export function playerClaims(state: GameState): readonly ClaimView[] {
  return buildPropertyView(state.knowledge, PLAYER, world(state.seed).truth.file.id).claims;
}

function bankClaims(state: GameState): readonly ClaimView[] {
  return buildPropertyView(state.knowledge, BANK, world(state.seed).truth.file.id).claims;
}

/** The bank is handed the seller's statements the player holds. It never sees the truth or the player's projections. */
function briefBank(state: GameState): GameState {
  const known = state.knowledge.byActor[PLAYER] ?? [];
  const forBank = known.filter((k) => k.claim.subject.startsWith("t12.") || k.claim.subject.startsWith("rentroll.")).map((k) => k.claim);
  return { ...state, knowledge: learnAll(state.knowledge, BANK, forBank, state.date) };
}

export function unitMix(state: GameState): UnitMix[] | null {
  const claims = playerClaims(state);
  const get = (subject: string) => {
    const c = claims.find((x) => x.subject === subject);
    return c && typeof c.value === "number" ? c.value : null;
  };
  const mix: UnitMix[] = [];
  for (const name of ["1BR", "2BR"] as const) {
    const units = get(`rentroll.count.${name}`);
    const sf = get(`rentroll.averageSf.${name}`);
    if (units === null || sf === null) return null;
    if (units > 0) mix.push({ name, units, averageSf: sf });
  }
  return mix;
}

export function diligenceCost(id: string): number {
  return figureValue(`slc.due-diligence.${id}-cost`);
}
export function diligenceDays(id: string): number {
  return figureValue(`slc.due-diligence.${id}-days`);
}

export function latestUnderwriting(state: GameState): UnderwritingVersion | null {
  return state.underwriting[state.underwriting.length - 1] ?? null;
}

function buildCommittee(state: GameState, version: UnderwritingVersion): Committee {
  const questions = committeeQuestions(version.inputs, underwrite(version.inputs), playerClaims(state), state.toured);
  return { forVersion: version.version, items: questions.map((q) => ({ ...q, answer: null, followUp: null, followUpAnswer: null })), complete: false };
}

/** Cash the player must bring on closing day, and how it is made up. */
export function closingFigures(state: GameState) {
  const contract = state.contract;
  if (!contract) return null;
  const terms = bankTerms();
  const loanAmount = state.loan.commitment ? state.loan.commitment.amount : 0;
  const closingCosts = contract.price * figureValue("slc.bank-loan.third-party-closing-costs");
  const loanFee = loanAmount * terms.feeRate;
  const deposit = escrow(state);
  const uses = contract.price + closingCosts + loanFee;
  const cashDue = uses - contract.credit - loanAmount - deposit;
  return { price: contract.price, credit: contract.credit, closingCosts, loanAmount, loanFee, deposit, uses, cashDue };
}

/** Whether walking away today returns the deposit, and why. */
export function depositRefundable(state: GameState): { refundable: boolean; reason: string } {
  const c = state.contract;
  if (!c) return { refundable: false, reason: "No contract." };
  if (!c.contingencyWaived) return { refundable: true, reason: "Your due diligence period is still open." };
  const { application, commitment } = state.loan;
  if (c.terms.financingContingency && application && (!commitment || commitment.amount < application.requested)) {
    return { refundable: true, reason: "Your contract depends on financing, and the bank has not committed to the amount you applied for." };
  }
  return { refundable: false, reason: "Your due diligence period has ended, so the seller keeps the deposit." };
}

/** Reasons time cannot move forward until the player decides something. */
export function blockers(state: GameState): string[] {
  const list: string[] = [];
  if (state.outcome) return ["This game has finished."];
  const c = state.contract;
  if (c && !state.owned) {
    if (compareDates(state.date, c.closingDate) >= 0) list.push("Today is closing day. Close the purchase or walk away.");
    else if (!c.contingencyWaived && compareDates(state.date, c.diligenceExpires) >= 0) {
      list.push("Your due diligence period ends today. Go ahead (your deposit is then at risk), ask for an extension, or walk away.");
    }
  }
  if (state.owned && !state.sale) {
    if (state.shortfall && !state.owned.saleClosesOn) list.push("You are out of cash. Sell the property to raise money.");
    if (!state.owned.saleClosesOn && state.owned.loanAmount > 0 && state.owned.monthsPosted >= LOAN_TERM_MONTHS() - SALE_LEAD_MONTHS) {
      list.push("Your loan falls due within three months and refinancing is not available in this phase. Sell the property.");
    }
  }
  return list;
}

function deadlineDates(state: GameState): CalendarDate[] {
  const dates: CalendarDate[] = state.pending.map((p) => p.dueOn);
  const c = state.contract;
  if (c && !state.owned) {
    if (!c.contingencyWaived) dates.push(c.diligenceExpires);
    dates.push(c.closingDate);
  }
  return dates.filter((d) => compareDates(d, state.date) > 0);
}

function nextMonthStart(date: CalendarDate): CalendarDate {
  return addMonths(firstOfMonth(date), 1);
}

// ---------------------------------------------------------------- time

function receivePending(state: GameState): GameState {
  let next = state;
  const due = state.pending.filter((p) => compareDates(p.dueOn, state.date) <= 0);
  if (due.length === 0) return state;
  next = { ...next, pending: state.pending.filter((p) => compareDates(p.dueOn, state.date) > 0) };
  const { truth } = world(state.seed);
  for (const item of due) {
    if (item.kind === "document") {
      next = note(deliver(next, item.documentId as DocumentId), `Received: ${item.label}.`);
    } else if (item.kind === "loan-quote") {
      const uw = bankUnderwriting(bankClaims(next), truth.askingPrice, truth.unitCount);
      if (uw) next = note(holdDocument(next, quoteDocument(truth.file.bankName, bankTerms(), uw, truth.askingPrice)), "Received: loan quote from the bank.");
    } else if (item.kind === "loan-commitment" && next.contract && next.loan.application) {
      const uw = bankUnderwriting(bankClaims(next), next.contract.price, truth.unitCount);
      if (uw) {
        const requested = next.loan.application.requested;
        const appraisal = appraisedValue(truth, next.seed, next.contract.price);
        const result = commitmentDocument(truth.file.bankName, bankTerms(), uw, next.contract.price, appraisal, requested);
        next = holdDocument(next, result.document);
        next = { ...next, loan: { ...next.loan, commitment: { amount: result.amount, appraisedValue: appraisal, receivedOn: next.date } } };
        next = note(next, `The bank commits to lend ${money(result.amount)}${result.amount < requested ? `, less than the ${money(requested)} you asked for` : ""}. The appraisal came in at ${money(appraisal)}.`);
      }
    }
  }
  return next;
}

function postOperatingMonth(state: GameState): GameState {
  const owned = state.owned!;
  const { truth, months } = world(state.seed);
  const m = owned.monthsPosted;
  const actual = months[m];
  if (!actual) throw new RuleError("The property has been held longer than this phase supports.");
  const dealId = truth.file.id;
  const at = { dealId, ownershipMonth: m };
  const postings: Posting[] = [
    { ...at, category: "Rent and other income", memo: `Month ${m + 1}: rent and other income collected`, amount: actual.effectiveGrossIncome },
    { ...at, category: "Operating expenses", memo: `Month ${m + 1}: operating expenses`, amount: -actual.operatingExpenses },
    { ...at, category: "Property tax", memo: `Month ${m + 1}: property tax`, amount: -actual.propertyTax },
    { ...at, category: "Management fee", memo: `Month ${m + 1}: management fee`, amount: -actual.managementFee },
    { ...at, category: "Capital spending", memo: `Month ${m + 1}: replacements and capital work`, amount: -actual.capital },
  ];
  if (owned.loanAmount > 0) {
    const period = loanSchedule(owned.loanAmount).periods[m]!;
    postings.push({ ...at, category: "Loan interest", memo: `Month ${m + 1}: loan interest`, amount: -period.interest });
    postings.push({ ...at, category: "Loan principal", memo: `Month ${m + 1}: loan principal`, amount: -period.principal });
  }
  let next = pay(state, postings);
  next = { ...next, owned: { ...owned, monthsPosted: m + 1 } };
  for (const text of actual.eventNotes) next = note(next, `${truth.file.name}: ${text}.`);
  return next;
}

function completeSale(state: GameState): GameState {
  const owned = state.owned!;
  const { truth, path } = world(state.seed);
  const holdMonths = owned.monthsPosted;
  const value = marketValueAt(truth, path, holdMonths);
  const discount = owned.forcedSale ? tuningNumber("sale.forcedSaleDiscount") : 0;
  const price = Math.round(value.price * (1 - discount));
  const sellingCosts = price * figureValue("slc.small-mf.selling-costs");
  const loanPayoff = loanBalanceAfter(owned.loanAmount, holdMonths);
  const prepaymentCharge = loanPayoff * prepaymentRate(bankTerms(), holdMonths);
  const dealId = truth.file.id;
  let next = pay(state, [
    { category: "Sale price", dealId, memo: `Sale of ${truth.file.name}`, amount: price },
    { category: "Selling costs", dealId, memo: "Broker commission and seller's closing costs", amount: -sellingCosts },
    { category: "Loan payoff", dealId, memo: "Loan repaid at sale", amount: -loanPayoff },
    { category: "Prepayment charge", dealId, memo: "Bank's charge for early repayment", amount: -prepaymentCharge },
  ]);
  next = {
    ...next,
    sale: { closedOn: next.date, holdMonths, price, capRate: value.capRate, buyerNoi: value.forwardNoi, sellingCosts, loanPayoff, prepaymentCharge, forced: owned.forcedSale },
    shortfall: false,
    outcome: cash(next) < 0 ? "out-of-cash" : "sold",
  };
  return note(next, `${truth.file.name} sold for ${money(price)}${owned.forcedSale ? " in a forced sale" : ""}. The post-mortem is in your Journal.`);
}

function monthStart(state: GameState): GameState {
  let next = pay(state, [{ category: "Overhead", dealId: null, memo: "Monthly overhead", amount: -tuningNumber("start.monthlyOverhead") }]);
  const owned = next.owned;
  if (owned && !next.sale && compareDates(next.date, owned.firstMonth) > 0) {
    next = postOperatingMonth(next);
    const o = next.owned!;
    const minimum = o.forcedSale ? 1 : tuningNumber("sale.earliestMonth");
    if (o.saleClosesOn && compareDates(next.date, o.saleClosesOn) >= 0 && o.monthsPosted >= minimum) next = completeSale(next);
  }
  if (!next.outcome && cash(next) < 0) {
    if (next.owned && !next.sale) {
      if (!next.shortfall) next = note({ ...next, shortfall: true }, "You have run out of cash. Bills are going unpaid.");
    } else {
      next = note({ ...next, outcome: "out-of-cash" }, "You have run out of cash with nothing left to sell. The game is over.");
    }
  }
  return next;
}

function stepOneDay(state: GameState): GameState {
  let next: GameState = { ...state, date: addDays(state.date, 1) };
  if (dateParts(next.date).day === 1) next = monthStart(next);
  return receivePending(next);
}

function advance(state: GameState, to: "day" | "event" | "month"): GameState {
  const stops = blockers(state);
  if (stops.length) throw new RuleError(stops.join(" "));
  const deadlines = deadlineDates(state).sort(compareDates);
  const monthEnd = nextMonthStart(state.date);
  let target: CalendarDate;
  if (to === "day") target = addDays(state.date, 1);
  else if (to === "month") target = deadlines[0] && compareDates(deadlines[0], monthEnd) < 0 ? deadlines[0] : monthEnd;
  else target = deadlines[0] ?? monthEnd;
  let next = state;
  while (compareDates(next.date, target) < 0) {
    next = stepOneDay(next);
    if (blockers(next).length) break;
  }
  return next;
}

// ---------------------------------------------------------------- actions

function makeContract(state: GameState, terms: OfferTerms, price: number): GameState {
  requireCash(state, terms.earnestMoney, "the earnest money");
  const contract: Contract = {
    price,
    terms,
    signedOn: state.date,
    diligenceExpires: addDays(state.date, terms.diligenceDays),
    closingDate: addDays(state.date, terms.closingDays),
    contingencyWaived: terms.diligenceDays === 0,
    extensionUsed: false,
    credit: terms.sellerCredit,
    grantedFindings: [],
  };
  const dealId = world(state.seed).truth.file.id;
  let next = pay(state, [
    { category: "Earnest money", dealId, memo: "Earnest money paid into escrow", amount: -terms.earnestMoney },
    { account: "escrow", category: "Earnest money", dealId, memo: "Earnest money held by the title company", amount: terms.earnestMoney },
  ]);
  next = { ...next, contract };
  return note(next, `Under contract at ${money(price)}. Due diligence ends ${contract.diligenceExpires}. Closing is ${contract.closingDate}. ${money(terms.earnestMoney)} is in escrow.`);
}

function validateTerms(terms: OfferTerms): void {
  const whole = (v: number) => Number.isFinite(v) && v >= 0;
  if (!(terms.price > 0)) throw new RuleError("Enter an offer price.");
  if (!whole(terms.earnestMoney) || !whole(terms.sellerCredit)) throw new RuleError("Earnest money and seller credit must be zero or more.");
  if (!Number.isInteger(terms.diligenceDays) || terms.diligenceDays < 0 || terms.diligenceDays > 90) throw new RuleError("Due diligence must be between 0 and 90 days.");
  if (!Number.isInteger(terms.closingDays) || terms.closingDays < 21 || terms.closingDays > 150) throw new RuleError("Closing must be between 21 and 150 days after signing.");
  if (terms.closingDays <= terms.diligenceDays) throw new RuleError("Closing must come after the end of due diligence.");
  if (terms.sellerCredit >= terms.price) throw new RuleError("The seller credit cannot be as large as the price.");
}

function requireReadyToOffer(state: GameState, price: number): UnderwritingVersion {
  const version = latestUnderwriting(state);
  if (!version) throw new RuleError("Submit your underwriting before making an offer.");
  if (version.status === "needs-fix") throw new RuleError("Your model's results differ from the engine's. Fix the model, or explain why your approach differs, before making an offer.");
  if (!state.committee || state.committee.forVersion !== version.version || !state.committee.complete) throw new RuleError("Answer the investment committee's questions on your latest underwriting before making an offer.");
  if (price > version.inputs.purchasePrice * 1.005) {
    throw new RuleError(`This price is above the ${money(version.inputs.purchasePrice)} you underwrote. Submit underwriting at the higher price first.`);
  }
  return version;
}

export function applyAction(state: GameState, action: Action): GameState {
  if (state.outcome) throw new RuleError("This game has finished. Start a new one to play again.");
  const { truth } = world(state.seed);
  const dealId = truth.file.id;

  switch (action.type) {
    case "advance":
      return advance(state, action.to);

    case "setInGameModel":
      return note({ ...state, settings: { inGameModel: action.allowed } }, action.allowed ? "Settings: the in-game model is switched on. You give up the practice of building the model yourself." : "Settings: the Excel route is required again.");

    case "signConfidentiality": {
      if (state.confidentialitySigned) throw new RuleError("You have already signed the confidentiality agreement.");
      let next: GameState = { ...state, confidentialitySigned: true };
      for (const id of ["offering-memorandum", "rent-roll", "t12", "tax-bill"] as const) next = deliver(next, id);
      return note(next, "Signed the confidentiality agreement. The broker sent the offering memorandum, rent roll, trailing 12 months and tax bill.");
    }

    case "tour": {
      if (!state.confidentialitySigned) throw new RuleError("Sign the confidentiality agreement first. The broker tours only registered buyers.");
      if (state.toured) throw new RuleError("You have already toured the property.");
      const pending: Pending = { kind: "document", documentId: "tour-notes", dueOn: addDays(state.date, 1), label: "your tour notes" };
      return note({ ...state, toured: true, pending: [...state.pending, pending] }, "Booked a tour for tomorrow.");
    }

    case "callAssessor": {
      if (!state.confidentialitySigned) throw new RuleError("You have no tax bill to ask about yet.");
      if (state.assessorCalled) throw new RuleError("You have already called the assessor's office.");
      const pending: Pending = { kind: "document", documentId: "assessor-call", dueOn: addDays(state.date, 1), label: "notes from the assessor's office" };
      return note({ ...state, assessorCalled: true, pending: [...state.pending, pending] }, "Left a message with the county assessor's office. They call back tomorrow.");
    }

    case "requestLoanQuote": {
      if (!state.confidentialitySigned) throw new RuleError("The bank needs the rent roll and trailing 12 months before it will quote.");
      if (state.loan.quoteRequested) throw new RuleError("You have already asked the bank for a quote.");
      const next = briefBank(state);
      const pending: Pending = { kind: "loan-quote", dueOn: addDays(state.date, 2), label: "loan quote" };
      return note({ ...next, loan: { ...next.loan, quoteRequested: true }, pending: [...next.pending, pending] }, `Sent the rent roll and trailing 12 months to ${truth.file.bankName} and asked for a quote.`);
    }

    case "submitUnderwriting": {
      if (state.owned) throw new RuleError("You already own the property.");
      const mix = unitMix(state);
      if (!mix) throw new RuleError("You need the rent roll before you can underwrite. Sign the confidentiality agreement.");
      if (action.route === "in-game" && !state.settings.inGameModel) throw new RuleError("Your first three deals in each property type use the Excel route. You can override this in Settings.");
      const problems = validateSubmission(action.submission);
      if (problems.length) throw new RuleError(`The submission has ${problems.length} problem${problems.length === 1 ? "" : "s"}: ${problems.map((p) => `${p.label}: ${p.message}`).join(" | ")}`);
      const inputs = toUnderwritingInputs(action.submission, mix);
      const reported = action.route === "excel" ? reportedOutputs(action.submission) : {};
      if (action.route === "excel") {
        const needed = ["noiYear1", "salePrice", "unleveredIrr", ...(inputs.loan ? ["leveredIrr", "equityMultiple"] : [])] as const;
        const missing = needed.filter((k) => reported[k as keyof typeof reported] === undefined);
        if (missing.length) throw new RuleError(`The Excel route needs your own results as well as your assumptions. Missing from "Your results": ${missing.join(", ")}.`);
      }
      const check = checkModel(inputs, reported);
      const version: UnderwritingVersion = {
        version: state.underwriting.length + 1,
        submittedOn: state.date,
        route: action.route,
        submission: action.submission,
        inputs,
        check,
        status: check.allWithin ? "ok" : "needs-fix",
        explanation: null,
      };
      let next: GameState = { ...state, underwriting: [...state.underwriting, version] };
      next = { ...next, committee: version.status === "ok" ? buildCommittee(next, version) : null };
      return note(next, `Underwriting version ${version.version} submitted by the ${action.route === "excel" ? "Excel" : "in-game"} route.${check.allWithin ? "" : " Its results differ from the engine's."}`);
    }

    case "explainModelDifference": {
      const version = latestUnderwriting(state);
      if (!version || version.status !== "needs-fix") throw new RuleError("There is no difference waiting for an explanation.");
      if (action.explanation.trim().length < 20) throw new RuleError("Explain in at least a sentence why your approach differs.");
      const explained: UnderwritingVersion = { ...version, status: "explained", explanation: action.explanation.trim() };
      const next: GameState = { ...state, underwriting: [...state.underwriting.slice(0, -1), explained] };
      return note({ ...next, committee: buildCommittee(next, explained) }, `You explained why your model differs from the engine and chose to continue with version ${version.version}.`);
    }

    case "answerCommittee": {
      const committee = state.committee;
      if (!committee) throw new RuleError("The committee has no questions for you yet.");
      const items = committee.items.map((item) => {
        const given = action.answers[item.id]?.trim();
        if (!given) return item;
        if (given.length < 20) throw new RuleError("Answer each question in at least a sentence.");
        if (item.answer === null) {
          return isThinAnswer(given)
            ? { ...item, answer: given, followUp: "Be specific. Which number are you relying on, and what did you see that supports it?" }
            : { ...item, answer: given };
        }
        if (item.followUp && item.followUpAnswer === null) return { ...item, followUpAnswer: given };
        return item;
      });
      const complete = items.every((item) => item.answer !== null && (item.followUp === null || item.followUpAnswer !== null));
      const next: GameState = { ...state, committee: { ...committee, items, complete } };
      return complete && !committee.complete ? note(next, "The investment committee has heard your answers. In Stage 1 it does not veto: the decision is yours.") : next;
    }

    case "submitOffer": {
      if (!state.confidentialitySigned) throw new RuleError("Sign the confidentiality agreement and review the package first.");
      if (state.contract) throw new RuleError("You are already under contract.");
      const maxRounds = tuningNumber("offer.maxRounds");
      if (state.offers.length >= maxRounds) throw new RuleError("The seller will not consider another offer. You can accept the final counter, if there is one, or walk away.");
      validateTerms(action.terms);
      const version = requireReadyToOffer(state, action.terms.price);
      requireCash(state, action.terms.earnestMoney, "the earnest money");
      const round = state.offers.length + 1;
      const response = respondToOffer(truth, action.terms, round);
      const committee = state.committee!;
      let next: GameState = {
        ...state,
        offers: [...state.offers, { round, date: state.date, terms: action.terms, response }],
        lockedRecords: [
          ...state.lockedRecords,
          {
            lockedOn: state.date,
            offerRound: round,
            underwritingVersion: version.version,
            inputs: version.inputs,
            documentsSeen: state.documents.map((d) => d.document.id),
            committeeAnswers: committee.items.map((i) => ({ question: i.text, answer: [i.answer, i.followUpAnswer].filter(Boolean).join(" / ") })),
            seed: state.seed,
          },
        ],
      };
      next = note(next, `Offer ${round}: ${money(action.terms.price)}. ${response.message}${response.kind === "counter" ? ` Counter: ${money(response.price)}.` : ""}`);
      if (response.kind === "accept") return makeContract(next, action.terms, action.terms.price);
      if (response.kind === "decline" && round >= maxRounds) return note({ ...next, outcome: "no-deal" }, "The seller has moved on to another buyer. This deal is over.");
      return next;
    }

    case "acceptCounter": {
      const last = state.offers[state.offers.length - 1];
      if (!last || last.response.kind !== "counter" || state.contract) throw new RuleError("There is no counter-offer to accept.");
      requireReadyToOffer(state, last.response.price);
      return makeContract(note(state, `You accepted the seller's counter of ${money(last.response.price)}.`), last.terms, last.response.price);
    }

    case "orderDiligence": {
      if (!state.contract || state.owned) throw new RuleError("Reports can be ordered once you are under contract.");
      const item = DILIGENCE_ITEMS.find((i) => i.id === action.item);
      if (!item) throw new RuleError("Unknown report.");
      if (state.diligenceOrdered.includes(item.id)) throw new RuleError(`You have already ordered the ${item.name.toLowerCase()}.`);
      const cost = diligenceCost(item.id);
      requireCash(state, cost, item.name.toLowerCase());
      const next = pay(state, [{ category: "Due diligence", dealId, memo: item.name, amount: -cost }]);
      const pending: Pending = { kind: "document", documentId: item.id, dueOn: addDays(state.date, diligenceDays(item.id)), label: item.name.toLowerCase() };
      return note({ ...next, diligenceOrdered: [...next.diligenceOrdered, item.id], pending: [...next.pending, pending] }, `Ordered: ${item.name}, ${money(cost)}, due ${pending.dueOn}.`);
    }

    case "applyForLoan": {
      if (!state.contract || state.owned) throw new RuleError("The bank takes an application once you are under contract.");
      if (state.loan.application) throw new RuleError("You have already applied for the loan.");
      if (!(action.amount > 0) || action.amount >= state.contract.price) throw new RuleError("Ask for a loan amount above zero and below the price.");
      const fee = figureValue("slc.bank-loan.appraisal-fee");
      requireCash(state, fee, "the appraisal fee");
      let next = briefBank(state);
      next = pay(next, [{ category: "Loan application", dealId, memo: "Appraisal fee paid to the bank", amount: -fee }]);
      const pending: Pending = { kind: "loan-commitment", dueOn: addDays(state.date, figureValue("slc.bank-loan.commitment-days")), label: "loan commitment" };
      return note({ ...next, loan: { ...next.loan, application: { appliedOn: state.date, requested: action.amount } }, pending: [...next.pending, pending] }, `Applied to ${truth.file.bankName} for ${money(action.amount)}. Paid ${money(fee)} for the appraisal. The answer is due ${pending.dueOn}.`);
    }

    case "requestExtension": {
      const c = state.contract;
      if (!c || state.owned) throw new RuleError("There is no contract to extend.");
      if (c.contingencyWaived) throw new RuleError("Your due diligence period has already ended.");
      if (c.extensionUsed) return note(state, "You asked for a second extension. The seller refused.");
      const days = tuningNumber("contract.extensionDays");
      const contract: Contract = { ...c, extensionUsed: true, diligenceExpires: addDays(c.diligenceExpires, days), closingDate: addDays(c.closingDate, days) };
      return note({ ...state, contract }, `The seller grants ${days} more days. Due diligence now ends ${contract.diligenceExpires} and closing moves to ${contract.closingDate}. He will not grant another.`);
    }

    case "requestPriceReduction": {
      const c = state.contract;
      if (!c || state.owned) throw new RuleError("There is no contract to renegotiate.");
      if (!(action.amount > 0)) throw new RuleError("Enter the reduction you are asking for.");
      const held = new Set(state.documents.flatMap((d) => d.findings));
      const supported = action.findings.filter((f) => held.has(f));
      const response = respondToRetrade(truth, action.amount, supported, c.grantedFindings);
      if (response.granted > 0) {
        const contract: Contract = { ...c, credit: c.credit + response.granted, grantedFindings: [...c.grantedFindings, ...supported.filter((f) => !c.grantedFindings.includes(f))] };
        return note({ ...state, contract }, `You asked for ${money(action.amount)} off. ${response.message} Credit at closing: ${money(response.granted)}.`);
      }
      return note({ ...state, unsupportedRetrades: state.unsupportedRetrades + 1 }, `You asked for ${money(action.amount)} off. ${response.message}`);
    }

    case "waiveContingency": {
      const c = state.contract;
      if (!c || state.owned) throw new RuleError("There is no contract.");
      if (c.contingencyWaived) throw new RuleError("Your due diligence period has already ended.");
      return note({ ...state, contract: { ...c, contingencyWaived: true } }, `You ended due diligence and are going ahead. Your ${money(escrow(state))} deposit is now at risk if you do not close.`);
    }

    case "walkAway": {
      if (state.owned) throw new RuleError("You own the property. To leave it you must sell.");
      if (!state.contract) return note({ ...state, outcome: "no-deal" }, "You passed on the deal.");
      const deposit = escrow(state);
      const { refundable, reason } = depositRefundable(state);
      const next = refundable
        ? pay(state, [
            { account: "escrow", category: "Earnest money", dealId, memo: "Deposit released from escrow", amount: -deposit },
            { category: "Earnest money", dealId, memo: "Deposit returned to you", amount: deposit },
          ])
        : pay(state, [{ account: "escrow", category: "Earnest money", dealId, memo: "Deposit forfeited to the seller", amount: -deposit }]);
      return note({ ...next, contract: null, outcome: "no-deal" }, `You walked away. ${reason} ${refundable ? `Your ${money(deposit)} deposit is returned.` : `You lose your ${money(deposit)} deposit.`} What you spent on reports is gone.`);
    }

    case "close": {
      const c = state.contract;
      if (!c || state.owned) throw new RuleError("There is nothing to close.");
      if (compareDates(state.date, c.closingDate) !== 0) throw new RuleError(`Closing is on ${c.closingDate}.`);
      const f = closingFigures(state)!;
      if (cash(state) < f.cashDue) {
        throw new RuleError(`You are ${money(f.cashDue - cash(state))} short. Closing needs ${money(f.cashDue)} more from you and you have ${money(cash(state))}. Ask the seller for a reduction if you have grounds, or walk away.`);
      }
      let next = pay(state, [
        { account: "escrow", category: "Earnest money", dealId, memo: "Deposit applied to the purchase", amount: -f.deposit },
        { category: "Earnest money", dealId, memo: "Deposit applied to the purchase", amount: f.deposit },
        { category: "Loan proceeds", dealId, memo: `Loan from ${truth.file.bankName}`, amount: f.loanAmount },
        { category: "Purchase price", dealId, memo: `Purchase of ${truth.file.name}`, amount: -f.price },
        { category: "Seller credit", dealId, memo: "Credit from the seller at closing", amount: f.credit },
        { category: "Closing costs", dealId, memo: "Title, escrow, legal and recording", amount: -f.closingCosts },
        { category: "Loan fee", dealId, memo: "Lender's origination fee", amount: -f.loanFee },
      ]);
      const first = dateParts(state.date).day === 1 ? state.date : nextMonthStart(state.date);
      next = {
        ...next,
        contract: { ...c, contingencyWaived: true },
        owned: { closedOn: state.date, firstMonth: first, price: f.price, credit: f.credit, closingCosts: f.closingCosts, loanAmount: f.loanAmount, loanFee: f.loanFee, monthsPosted: 0, saleClosesOn: null, forcedSale: false },
      };
      next = holdDocument(next, closingStatement(truth.file.name, f, state.date));
      return note(next, `Closed on ${truth.file.name}. You brought ${money(f.cashDue)} to closing. Operations start ${first}.`);
    }

    case "askBrokerOpinion": {
      const owned = state.owned;
      if (!owned || state.sale) throw new RuleError("You have nothing to value.");
      const value = marketValueAt(truth, world(state.seed).path, owned.monthsPosted);
      const middle = Math.round(value.price / 10_000) * 10_000;
      const document: GameDocument = {
        id: "broker-opinion",
        title: `Broker's opinion of value, ${state.date}`,
        from: truth.file.brokerName,
        kind: "letter",
        sections: [
          {
            heading: "Opinion of value",
            paragraphs: [
              `If you listed today I would expect offers of about ${money(middle)}, in a range of ${money(middle * 0.96)} to ${money(middle * 1.04)}. Buyers of small buildings here are paying cap rates near ${(value.capRate * 100).toFixed(2)}% on their own view of next year's income, with taxes reset to their price.`,
              `A sale takes about ${tuningNumber("sale.daysToClose")} days. Selling costs run about ${(figureValue("slc.small-mf.selling-costs") * 100).toFixed(1)}% of the price.`,
            ],
            table: null,
          },
        ],
      };
      return note(holdDocument(state, document), "The broker sent an opinion of value.");
    }

    case "sell":
    case "forcedSale": {
      const owned = state.owned;
      if (!owned || state.sale) throw new RuleError("You have nothing to sell.");
      if (owned.saleClosesOn) throw new RuleError(`The property is already being sold. Closing is expected on or after ${owned.saleClosesOn}.`);
      const forced = action.type === "forcedSale";
      if (forced && !state.shortfall) throw new RuleError("A forced sale is only for when you are out of cash.");
      const earliest = tuningNumber("sale.earliestMonth");
      if (!forced && owned.monthsPosted < earliest - 2) throw new RuleError(`In this phase the earliest sale closes after ${earliest} months of ownership. You can list from month ${earliest - 2}.`);
      const closes = addDays(state.date, forced ? 30 : tuningNumber("sale.daysToClose"));
      return note({ ...state, owned: { ...owned, saleClosesOn: closes, forcedSale: forced } }, forced ? `Forced sale started. Buyers know you must sell: expect about ${(tuningNumber("sale.forcedSaleDiscount") * 100).toFixed(0)}% less than the market price. Closing on the first of the month after ${closes}.` : `Listed for sale. Closing on the first of the month after ${closes}.`);
    }
  }
}

function closingStatement(name: string, f: NonNullable<ReturnType<typeof closingFigures>>, date: CalendarDate): GameDocument {
  return {
    id: "closing-statement",
    title: `Closing statement, ${date}`,
    from: "Title company",
    kind: "closing-statement",
    sections: [
      {
        heading: "Sources and uses",
        paragraphs: [`Purchase of ${name}. Sources equal uses. No tax or rent prorations are made in this phase.`],
        table: {
          caption: "Sources and uses at closing",
          columns: ["Item", "Uses", "Sources"],
          rows: [
            ["Purchase price", f.price, null],
            ["Closing costs", f.closingCosts, null],
            ["Lender's fee", f.loanFee, null],
            ["Loan", null, f.loanAmount],
            ["Seller credit", null, f.credit],
            ["Earnest money already in escrow", null, f.deposit],
            ["Cash from you at closing", null, f.cashDue],
            ["Total", f.uses, f.loanAmount + f.credit + f.deposit + f.cashDue],
          ],
        },
      },
    ],
  };
}
