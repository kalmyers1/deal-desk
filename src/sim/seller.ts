/**
 * The seller of the Phase 2 deal. Deterministic: the same offer always gets
 * the same answer (the advisor review accepted this for a single deal).
 *
 * The seller weighs price, certainty and speed (SPEC section 11), so each
 * term moves the price he will accept. A counter never states his minimum:
 * it sits part of the way from his acceptance price up to asking, and comes
 * down round by round.
 */
import { tuningNumber } from "../schema/figures";
import type { DealTruth } from "./firstDeal";
import { retradeSupport } from "./firstDeal";

export interface OfferTerms {
  readonly price: number;
  readonly earnestMoney: number;
  readonly diligenceDays: number;
  readonly financingContingency: boolean;
  readonly closingDays: number;
  readonly asIs: boolean;
  /** Money the buyer asks the seller to give back at closing. */
  readonly sellerCredit: number;
}

export type SellerResponse =
  | { readonly kind: "accept"; readonly message: string }
  | { readonly kind: "counter"; readonly price: number; readonly message: string }
  | { readonly kind: "decline"; readonly message: string };

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** The price at which this seller takes these terms. Truth: never shown. */
export function acceptancePrice(truth: DealTruth, terms: OfferTerms): number {
  let adjustment = 0;
  if (terms.financingContingency) adjustment += tuningNumber("seller.terms.financingContingency");
  if (terms.diligenceDays > 30) adjustment += Math.ceil((terms.diligenceDays - 30) / 15) * tuningNumber("seller.terms.longDiligencePer15Days");
  if (terms.asIs) adjustment += tuningNumber("seller.terms.asIs");
  if (terms.earnestMoney >= 0.03 * terms.price) adjustment += tuningNumber("seller.terms.strongDeposit");
  if (terms.closingDays <= 45) adjustment += tuningNumber("seller.terms.fastClose");
  if (terms.closingDays > 75) adjustment += tuningNumber("seller.terms.slowClose");
  return truth.sellerMinimum * (1 + adjustment);
}

export function respondToOffer(truth: DealTruth, terms: OfferTerms, round: number): SellerResponse {
  const net = terms.price - terms.sellerCredit;
  if (terms.earnestMoney < tuningNumber("offer.minEarnestMoneyShare") * terms.price) {
    return { kind: "decline", message: "The seller will not consider an offer with so little earnest money behind it." };
  }
  const threshold = acceptancePrice(truth, terms);
  if (net >= threshold) return { kind: "accept", message: "The seller accepts your offer. The purchase contract is signed today." };
  if (net < threshold * (1 - tuningNumber("offer.counterBand"))) {
    return { kind: "decline", message: "The seller thanks you for the offer and declines. The broker says you are too far apart for a counter." };
  }
  const step = tuningNumber(`offer.counterStep${Math.min(3, Math.max(1, round))}`);
  const counter = roundTo(threshold + (truth.askingPrice - threshold) * step, 5_000) + terms.sellerCredit;
  return {
    kind: "counter",
    price: Math.max(counter, terms.price + 5_000),
    message: round >= 3 ? "The seller makes a final counter on your other terms." : "The seller counters on price and accepts your other terms.",
  };
}

export type RetradeResponse = { readonly granted: number; readonly message: string };

/** A price reduction is granted only for findings the buyer can document, and only for what they really cost. */
export function respondToRetrade(truth: DealTruth, amount: number, supportedFindings: readonly string[], alreadyGranted: readonly string[]): RetradeResponse {
  const support = retradeSupport(truth);
  const fresh = supportedFindings.filter((id) => support[id] && !alreadyGranted.includes(id));
  if (fresh.length === 0) {
    return { granted: 0, message: "The seller refuses. The broker says you have shown nothing new about the property, and that she will remember requests made without a reason." };
  }
  const supported = fresh.reduce((total, id) => total + support[id]!.amount, 0);
  const granted = Math.min(amount, supported);
  return {
    granted,
    message:
      amount > supported
        ? "The seller agrees to part of your request: a credit at closing for what the reports support, and no more."
        : "The seller agrees to the credit at closing.",
  };
}
