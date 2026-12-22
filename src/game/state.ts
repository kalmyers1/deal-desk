/**
 * Everything the game remembers. Plain data only, so a game can be rebuilt
 * exactly by replaying its actions from its seed (see ./session.ts).
 *
 * The truth about the property is NOT stored here. It is derived from the
 * seed by the simulation whenever a rule needs it, and screens never receive
 * this state: they receive the view built in ./view.ts.
 */
import type { CalendarDate, UnderwritingInputs } from "../engine";
import type { GameDocument } from "../schema/documents";
import type { OfferTerms, SellerResponse } from "../sim/seller";
import type { CommitteeQuestion } from "./committee";
import type { KnowledgeStore } from "./knowledge";
import type { Ledger } from "./ledger";
import type { ModelCheck } from "./modelCheck";
import type { Submission } from "./submission";

export const DILIGENCE_ITEMS = [
  { id: "title-survey", name: "Title commitment and survey", scope: "Who owns it, what is recorded against it, and where the lot lines are." },
  { id: "phase-1", name: "Phase I environmental report", scope: "Past uses of the site and its neighbors. Records and a site visit only: no sampling." },
  { id: "condition-report", name: "Property condition report", scope: "An engineer's visual inspection of roof, structure and systems, with expected costs." },
  { id: "zoning-report", name: "Zoning report", scope: "Whether the current use is allowed and whether violations are on file." },
  { id: "lease-audit", name: "Lease audit and estoppels", scope: "Each lease and tenant ledger checked against the rent roll, with letters from tenants." },
  { id: "insurance-quote", name: "Insurance quote", scope: "What a new owner would pay for cover." },
] as const;
export type DiligenceId = (typeof DILIGENCE_ITEMS)[number]["id"];

export interface HeldDocument {
  readonly document: GameDocument;
  readonly receivedOn: CalendarDate;
  /** Findings this document supports in a price renegotiation. */
  readonly findings: readonly string[];
}

export interface JournalEntry {
  readonly date: CalendarDate;
  readonly text: string;
}

export type Pending =
  | { readonly kind: "document"; readonly documentId: string; readonly dueOn: CalendarDate; readonly label: string }
  | { readonly kind: "loan-quote"; readonly dueOn: CalendarDate; readonly label: string }
  | { readonly kind: "loan-commitment"; readonly dueOn: CalendarDate; readonly label: string };

export interface UnderwritingVersion {
  readonly version: number;
  readonly submittedOn: CalendarDate;
  readonly route: "excel" | "in-game";
  readonly submission: Submission;
  readonly inputs: UnderwritingInputs;
  readonly check: ModelCheck;
  /** "needs-fix": results differ from the engine and the player has neither fixed nor explained it. */
  readonly status: "ok" | "needs-fix" | "explained";
  readonly explanation: string | null;
}

export interface CommitteeItem extends CommitteeQuestion {
  readonly answer: string | null;
  readonly followUp: string | null;
  readonly followUpAnswer: string | null;
}

export interface Committee {
  readonly forVersion: number;
  readonly items: readonly CommitteeItem[];
  readonly complete: boolean;
}

export interface OfferRecord {
  readonly round: number;
  readonly date: CalendarDate;
  readonly terms: OfferTerms;
  readonly response: SellerResponse;
}

/** Frozen when an offer is made (SPEC section 10). Never edited: a later change makes a new record. */
export interface LockedRecord {
  readonly lockedOn: CalendarDate;
  readonly offerRound: number;
  readonly underwritingVersion: number;
  readonly inputs: UnderwritingInputs;
  readonly documentsSeen: readonly string[];
  readonly committeeAnswers: readonly { readonly question: string; readonly answer: string }[];
  readonly seed: string;
}

export interface Contract {
  readonly price: number;
  readonly terms: OfferTerms;
  readonly signedOn: CalendarDate;
  readonly diligenceExpires: CalendarDate;
  readonly closingDate: CalendarDate;
  readonly contingencyWaived: boolean;
  readonly extensionUsed: boolean;
  /** Credits from the seller at closing: the one in the offer plus any won in renegotiation. */
  readonly credit: number;
  readonly grantedFindings: readonly string[];
}

export interface LoanState {
  readonly quoteRequested: boolean;
  readonly application: { readonly appliedOn: CalendarDate; readonly requested: number } | null;
  readonly commitment: { readonly amount: number; readonly appraisedValue: number; readonly receivedOn: CalendarDate } | null;
}

export interface Owned {
  readonly closedOn: CalendarDate;
  /** Operations and loan payments start on the first of the month after closing. */
  readonly firstMonth: CalendarDate;
  readonly price: number;
  readonly credit: number;
  readonly closingCosts: number;
  readonly loanAmount: number;
  readonly loanFee: number;
  /** Whole months of operations posted to the ledger so far. */
  readonly monthsPosted: number;
  readonly saleClosesOn: CalendarDate | null;
  readonly forcedSale: boolean;
}

export interface SaleResult {
  readonly closedOn: CalendarDate;
  readonly holdMonths: number;
  readonly price: number;
  readonly capRate: number;
  readonly buyerNoi: number;
  readonly sellingCosts: number;
  readonly loanPayoff: number;
  readonly prepaymentCharge: number;
  readonly forced: boolean;
}

export type Outcome = "sold" | "no-deal" | "out-of-cash";

export interface GameState {
  readonly seed: string;
  readonly date: CalendarDate;
  readonly ledger: Ledger;
  readonly knowledge: KnowledgeStore;
  readonly documents: readonly HeldDocument[];
  readonly journal: readonly JournalEntry[];
  readonly pending: readonly Pending[];
  readonly settings: { readonly inGameModel: boolean };
  readonly confidentialitySigned: boolean;
  readonly toured: boolean;
  readonly assessorCalled: boolean;
  readonly underwriting: readonly UnderwritingVersion[];
  readonly committee: Committee | null;
  readonly offers: readonly OfferRecord[];
  readonly lockedRecords: readonly LockedRecord[];
  readonly contract: Contract | null;
  readonly loan: LoanState;
  readonly diligenceOrdered: readonly DiligenceId[];
  readonly unsupportedRetrades: number;
  readonly owned: Owned | null;
  readonly sale: SaleResult | null;
  /** Cash has gone below zero while a property is owned. Time stops until the player acts. */
  readonly shortfall: boolean;
  readonly outcome: Outcome | null;
}

/** Everything the player can do. A saved game is its seed plus the list of these, in order. */
export type Action =
  | { readonly type: "signConfidentiality" }
  | { readonly type: "tour" }
  | { readonly type: "callAssessor" }
  | { readonly type: "requestLoanQuote" }
  | { readonly type: "setInGameModel"; readonly allowed: boolean }
  | { readonly type: "submitUnderwriting"; readonly route: "excel" | "in-game"; readonly submission: Submission }
  | { readonly type: "explainModelDifference"; readonly explanation: string }
  | { readonly type: "answerCommittee"; readonly answers: Readonly<Record<string, string>> }
  | { readonly type: "submitOffer"; readonly terms: OfferTerms }
  | { readonly type: "acceptCounter" }
  | { readonly type: "orderDiligence"; readonly item: DiligenceId }
  | { readonly type: "applyForLoan"; readonly amount: number }
  | { readonly type: "requestExtension" }
  | { readonly type: "requestPriceReduction"; readonly amount: number; readonly findings: readonly string[] }
  | { readonly type: "waiveContingency" }
  | { readonly type: "walkAway" }
  | { readonly type: "close" }
  | { readonly type: "askBrokerOpinion" }
  | { readonly type: "sell" }
  | { readonly type: "forcedSale" }
  | { readonly type: "advance"; readonly to: "day" | "event" | "month" };

/** Thrown when an action is not allowed. The message is written for the player. */
export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}
