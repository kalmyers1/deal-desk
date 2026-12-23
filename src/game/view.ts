/**
 * THE VIEW: everything a screen or the Excel export may know about a game.
 *
 * This is the second half of the one door (see ./knowledge.ts). Every field
 * is copied out by name from things the player has been told or has done.
 * The seller's minimum, the property's real value and the market's future
 * are never read here. After the sale the post-mortem does reveal what was
 * true, which is its purpose.
 *
 * The result is a frozen deep copy, so no screen can reach back into the game.
 */
import { addMonths, compareDates, sensitivityTables, sum, underwrite } from "../engine";
import type { CalendarDate, SensitivityTable, UnderwritingResult } from "../engine";
import type { GameDocument } from "../schema/documents";
import { figure, tuningNumber } from "../schema/figures";
import type { ClaimView } from "./knowledge";
import { bankTerms } from "./lender";
import type { BankTerms } from "./lender";
import type { LedgerEntry } from "./ledger";
import { buildPostMortem } from "./postMortem";
import type { PostMortem } from "./postMortem";
import { blockers, cash, closingFigures, depositRefundable, diligenceCost, diligenceDays, escrow, latestUnderwriting, loanBalanceAfter, LOAN_TERM_MONTHS, playerClaims, unitMix, world } from "./rules";
import { DILIGENCE_ITEMS } from "./state";
import type { Committee, GameState, JournalEntry, OfferRecord, Outcome, SaleResult, UnderwritingVersion } from "./state";
import type { UnitMix } from "./submission";

export interface StatusBar {
  readonly date: string;
  readonly cash: number;
  readonly committedCash: number;
  readonly monthlyBurn: number;
  readonly burnBasis: string;
  /** Null when cash is not falling. */
  readonly monthsOfCash: number | null;
  readonly nextDeadline: { readonly date: string; readonly label: string } | null;
  readonly attention: string;
}

export interface UnderwritingView {
  readonly version: number;
  readonly submittedOn: string;
  readonly route: "excel" | "in-game";
  readonly status: UnderwritingVersion["status"];
  readonly explanation: string | null;
  readonly check: UnderwritingVersion["check"];
  readonly submission: UnderwritingVersion["submission"];
  readonly result: UnderwritingResult;
  readonly sensitivity: { readonly exitCapVsRentGrowth: SensitivityTable; readonly priceVsInterestRate: SensitivityTable | null };
}

export interface StatementMonth {
  readonly month: number;
  readonly income: number;
  readonly operatingExpenses: number;
  readonly propertyTax: number;
  readonly managementFee: number;
  readonly noi: number;
  readonly capital: number;
  readonly loanInterest: number;
  readonly loanPrincipal: number;
  readonly cashFlow: number;
  readonly notes: readonly string[];
}

export interface GameView {
  readonly seed: string;
  readonly status: StatusBar;
  readonly stage: "Listed" | "Reviewing the package" | "Negotiating" | "Under contract" | "Owned" | "Selling" | "Sold" | "No deal" | "Out of cash";
  readonly outcome: Outcome | null;
  readonly blockers: readonly string[];
  readonly listing: { readonly id: string; readonly name: string; readonly address: string; readonly lat: number; readonly lng: number; readonly askingPrice: number | null; readonly units: number | null };
  readonly documents: readonly { readonly document: GameDocument; readonly receivedOn: string; readonly findings: readonly string[] }[];
  readonly facts: readonly ClaimView[];
  readonly unitMix: readonly UnitMix[] | null;
  readonly journal: readonly JournalEntry[];
  readonly pending: readonly { readonly label: string; readonly dueOn: string }[];
  readonly settings: { readonly inGameModel: boolean };
  readonly done: { readonly confidentialitySigned: boolean; readonly toured: boolean; readonly assessorCalled: boolean; readonly quoteRequested: boolean };
  readonly underwriting: readonly UnderwritingView[];
  readonly committee: Committee | null;
  readonly offers: readonly OfferRecord[];
  readonly offerRoundsLeft: number;
  readonly readyToOffer: { readonly ready: boolean; readonly reason: string; readonly steps: readonly { readonly label: string; readonly done: boolean; readonly where: string }[] };
  readonly contract: {
    readonly price: number;
    readonly signedOn: string;
    readonly diligenceExpires: string;
    readonly closingDate: string;
    readonly contingencyWaived: boolean;
    readonly extensionUsed: boolean;
    readonly credit: number;
    readonly deposit: number;
    readonly depositRefundable: boolean;
    readonly depositReason: string;
    readonly financingContingency: boolean;
    readonly closing: NonNullable<ReturnType<typeof closingFigures>>;
    readonly availableFindings: readonly string[];
  } | null;
  readonly diligence: readonly { readonly id: string; readonly name: string; readonly scope: string; readonly cost: number; readonly days: number; readonly ordered: boolean; readonly received: boolean }[];
  readonly loan: {
    readonly terms: BankTerms;
    readonly bankName: string;
    readonly quoteReceived: boolean;
    readonly application: GameState["loan"]["application"];
    readonly commitment: GameState["loan"]["commitment"];
  };
  readonly owned: {
    readonly closedOn: string;
    readonly firstMonth: string;
    readonly price: number;
    readonly loanAmount: number;
    readonly loanBalance: number;
    readonly loanDueOn: string | null;
    readonly monthsOwned: number;
    readonly statements: readonly StatementMonth[];
    readonly saleClosesOn: string | null;
    readonly forcedSale: boolean;
    readonly canListFromMonth: number;
  } | null;
  readonly sale: SaleResult | null;
  readonly postMortem: PostMortem | null;
  readonly ledger: readonly LedgerEntry[];
  /** Figures in use that the project owner has not yet approved. */
  readonly unapprovedFigures: number;
}

// Underwriting results depend only on the frozen inputs of a version, so they are worked out once per version.
const resultCache = new WeakMap<object, { result: UnderwritingResult; sensitivity: UnderwritingView["sensitivity"] }>();
function resultsFor(version: UnderwritingVersion) {
  let cached = resultCache.get(version.inputs);
  if (!cached) {
    cached = { result: underwrite(version.inputs), sensitivity: sensitivityTables(version.inputs, { minDscr: bankTerms().minDscr }) };
    resultCache.set(version.inputs, cached);
  }
  return cached;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function stageOf(state: GameState): GameView["stage"] {
  if (state.outcome === "sold") return "Sold";
  if (state.outcome === "no-deal") return "No deal";
  if (state.outcome === "out-of-cash") return "Out of cash";
  if (state.owned) return state.owned.saleClosesOn ? "Selling" : "Owned";
  if (state.contract) return "Under contract";
  if (state.offers.length) return "Negotiating";
  return state.confidentialitySigned ? "Reviewing the package" : "Listed";
}

function statements(state: GameState): StatementMonth[] {
  const owned = state.owned;
  if (!owned) return [];
  const { months } = world(state.seed);
  const dealId = world(state.seed).truth.file.id;
  const byMonth = new Map<number, LedgerEntry[]>();
  for (const e of state.ledger) {
    if (e.dealId !== dealId || e.ownershipMonth === null) continue;
    const list = byMonth.get(e.ownershipMonth) ?? [];
    list.push(e);
    byMonth.set(e.ownershipMonth, list);
  }
  const rows: StatementMonth[] = [];
  for (let m = 0; m < owned.monthsPosted; m++) {
    const entries = byMonth.get(m) ?? [];
    const of = (category: string) => sum(entries.filter((e) => e.category === category).map((e) => e.cents)) / 100;
    const income = of("Rent and other income");
    const operatingExpenses = of("Operating expenses");
    const propertyTax = of("Property tax");
    const managementFee = of("Management fee");
    const capital = of("Capital spending");
    const loanInterest = of("Loan interest");
    const loanPrincipal = of("Loan principal");
    const noi = income + operatingExpenses + propertyTax + managementFee;
    rows.push({ month: m + 1, income, operatingExpenses, propertyTax, managementFee, noi, capital, loanInterest, loanPrincipal, cashFlow: noi + capital + loanInterest + loanPrincipal, notes: [...months[m]!.eventNotes] });
  }
  return rows;
}

function statusBar(state: GameState, rows: readonly StatementMonth[]): StatusBar {
  const overhead = tuningNumber("start.monthlyOverhead");
  const last = state.owned && !state.sale ? rows[rows.length - 1] : undefined;
  const propertyCash = last ? last.cashFlow : 0;
  const monthlyBurn = overhead - propertyCash;
  const available = cash(state);
  const deadlines: { date: CalendarDate; label: string }[] = state.pending.map((p) => ({ date: p.dueOn, label: `Due: ${p.label}` }));
  const c = state.contract;
  if (c && !state.owned) {
    if (!c.contingencyWaived) deadlines.push({ date: c.diligenceExpires, label: "Due diligence ends: deposit at risk after this" });
    deadlines.push({ date: c.closingDate, label: "Closing" });
  }
  if (state.owned && !state.sale) {
    if (state.owned.saleClosesOn) deadlines.push({ date: state.owned.saleClosesOn, label: "Sale closes on the first of the month after this" });
    else if (state.owned.loanAmount > 0) deadlines.push({ date: addMonths(state.owned.firstMonth, LOAN_TERM_MONTHS()), label: "Loan falls due" });
  }
  deadlines.sort((a, b) => compareDates(a.date, b.date));
  const next = deadlines.find((d) => compareDates(d.date, state.date) >= 0) ?? null;
  return {
    date: state.date,
    cash: available,
    committedCash: escrow(state),
    monthlyBurn,
    burnBasis: last ? `Overhead of $${overhead.toLocaleString("en-US")} less last month's cash flow from the property after loan payments ($${Math.round(propertyCash).toLocaleString("en-US")})` : `Overhead of $${overhead.toLocaleString("en-US")} a month. No property income yet.`,
    monthsOfCash: monthlyBurn > 0 ? Math.max(0, available) / monthlyBurn : null,
    nextDeadline: next ? { date: next.date, label: next.label } : null,
    attention: "Not modelled in this phase",
  };
}

function readiness(state: GameState): GameView["readyToOffer"] {
  const version = latestUnderwriting(state);
  const modelOk = version !== undefined && version !== null && version.status !== "needs-fix";
  const committeeOk = modelOk && state.committee !== null && state.committee.forVersion === version.version && state.committee.complete;
  const roundsLeft = tuningNumber("offer.maxRounds") - state.offers.length;
  const steps = [
    { label: "Sign the confidentiality agreement", done: state.confidentialitySigned, where: "Tasks tab" },
    { label: "Submit your underwriting", done: Boolean(version), where: "Underwriting tab: import your workbook, or use the in-game model if you switched it on in Settings" },
    { label: "Your model's results match the engine's, or you have explained the difference", done: modelOk, where: "Underwriting tab: the table that compares your results with the engine's" },
    { label: "Answer every investment committee question, including any follow-up", done: committeeOk, where: "Underwriting tab, at the bottom: type an answer in each box and press Give your answers" },
    { label: "The seller will still take an offer", done: roundsLeft > 0, where: "The seller answers three offers. After that you can accept the last counter or pass." },
  ];
  const next = steps.find((s) => !s.done);
  if (next) return { ready: false, reason: `Not ready to offer yet. Next: ${next.label.charAt(0).toLowerCase()}${next.label.slice(1)} (${next.where}).`, steps };
  return { ready: true, reason: `Ready. You can offer up to the ${"$" + version!.inputs.purchasePrice.toLocaleString("en-US")} you underwrote. To offer more, submit underwriting at the higher price first.`, steps };
}

const USED_FIGURES = ["slc.bank-loan.rate", "slc.bank-loan.max-ltv", "slc.bank-loan.min-dscr", "slc.bank-loan.amortization", "slc.bank-loan.term", "slc.small-mf.cap-rate", "slc.small-mf.vacancy", "slc.small-mf.rent-1br", "slc.small-mf.rent-2br", "slc.small-mf.property-tax-rate"];

export function buildView(state: GameState): GameView {
  const { truth } = world(state.seed);
  const claims = playerClaims(state);
  const claimNumber = (subject: string) => {
    const c = claims.find((x) => x.subject === subject);
    return c && typeof c.value === "number" ? c.value : null;
  };
  const rows = statements(state);
  const c = state.contract;
  const held = new Set(state.documents.map((d) => d.document.id));
  const owned = state.owned;

  const view: GameView = {
    seed: state.seed,
    status: statusBar(state, rows),
    stage: stageOf(state),
    outcome: state.outcome,
    blockers: blockers(state),
    // A listing's name, location and asking price are public.
    listing: { id: truth.file.id, name: truth.file.name, address: truth.file.addressLine, lat: truth.file.pin.lat, lng: truth.file.pin.lng, askingPrice: claimNumber("facts.askingPrice"), units: claimNumber("facts.units") },
    documents: state.documents.map((d) => ({ document: d.document, receivedOn: d.receivedOn, findings: d.findings })),
    facts: claims,
    unitMix: unitMix(state),
    journal: state.journal,
    pending: state.pending.map((p) => ({ label: p.label, dueOn: p.dueOn })),
    settings: { inGameModel: state.settings.inGameModel },
    done: { confidentialitySigned: state.confidentialitySigned, toured: state.toured, assessorCalled: state.assessorCalled, quoteRequested: state.loan.quoteRequested },
    underwriting: state.underwriting.map((v) => ({
      version: v.version,
      submittedOn: v.submittedOn,
      route: v.route,
      status: v.status,
      explanation: v.explanation,
      check: v.check,
      submission: v.submission,
      ...resultsFor(v),
    })),
    committee: state.committee,
    offers: state.offers,
    offerRoundsLeft: Math.max(0, tuningNumber("offer.maxRounds") - state.offers.length),
    readyToOffer: readiness(state),
    contract:
      c && !state.outcome?.startsWith("no")
        ? {
            price: c.price,
            signedOn: c.signedOn,
            diligenceExpires: c.diligenceExpires,
            closingDate: c.closingDate,
            contingencyWaived: c.contingencyWaived,
            extensionUsed: c.extensionUsed,
            credit: c.credit,
            deposit: escrow(state),
            depositRefundable: depositRefundable(state).refundable,
            depositReason: depositRefundable(state).reason,
            financingContingency: c.terms.financingContingency,
            closing: closingFigures(state)!,
            availableFindings: state.documents.flatMap((d) => d.findings).filter((f) => !c.grantedFindings.includes(f)),
          }
        : null,
    diligence: DILIGENCE_ITEMS.map((item) => ({ id: item.id, name: item.name, scope: item.scope, cost: diligenceCost(item.id), days: diligenceDays(item.id), ordered: state.diligenceOrdered.includes(item.id), received: held.has(item.id) })),
    loan: { terms: bankTerms(), bankName: truth.file.bankName, quoteReceived: held.has("loan-quote"), application: state.loan.application, commitment: state.loan.commitment },
    owned: owned
      ? {
          closedOn: owned.closedOn,
          firstMonth: owned.firstMonth,
          price: owned.price,
          loanAmount: owned.loanAmount,
          loanBalance: loanBalanceAfter(owned.loanAmount, owned.monthsPosted),
          loanDueOn: owned.loanAmount > 0 ? addMonths(owned.firstMonth, LOAN_TERM_MONTHS()) : null,
          monthsOwned: owned.monthsPosted,
          statements: rows,
          saleClosesOn: owned.saleClosesOn,
          forcedSale: owned.forcedSale,
          canListFromMonth: tuningNumber("sale.earliestMonth") - 2,
        }
      : null,
    sale: state.sale,
    postMortem: state.sale ? buildPostMortem(state) : null,
    ledger: state.ledger,
    unapprovedFigures: USED_FIGURES.filter((id) => figure(id).approval !== "approved").length,
  };
  return deepFreeze(structuredClone(view));
}
