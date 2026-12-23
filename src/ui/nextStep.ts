/**
 * The "what now" line under the status bar.
 *
 * It says where the deal stands and which moves are open, using only the
 * player's view. It never says which move is wise: it lists what can be done,
 * not what should be found (SPEC section 2, "no labels").
 */
import type { GameView } from "../game";

export type DeskTab = "Overview" | "Documents" | "Tasks" | "Underwriting" | "Offer and contract" | "Loan";
export type PageName = "Neighborhood" | "Deal Desk" | "Portfolio" | "Journal" | "Data sources" | "Settings" | "Engine test page";

export type Go = { readonly kind: "page"; readonly label: string; readonly page: PageName; readonly tab?: DeskTab } | { readonly kind: "advance"; readonly label: string };

export interface NextStep {
  readonly title: string;
  readonly detail: string;
  readonly go: Go | null;
}

const desk = (tab: DeskTab): Go => ({ kind: "page", label: `Go to ${tab}`, page: "Deal Desk", tab });
const WAIT: Go = { kind: "advance", label: "Advance to the next event" };

export function nextStep(view: GameView): NextStep {
  if (view.outcome === "sold") return { title: "The property is sold. The game is over.", detail: "The post-mortem compares what you underwrote with what happened.", go: { kind: "page", label: "Read the post-mortem", page: "Journal" } };
  if (view.outcome !== null) return { title: `The game is over: ${view.stage.toLowerCase()}.`, detail: "The Journal has the record of what happened.", go: { kind: "page", label: "Open the Journal", page: "Journal" } };

  if (view.blockers.length) {
    const where: Go = view.owned ? { kind: "page", label: "Go to Portfolio", page: "Portfolio" } : desk("Offer and contract");
    return { title: "Time is stopped until you decide.", detail: view.blockers[0] ?? "", go: where };
  }

  const waiting = view.pending.length;
  const waitingText = waiting ? `${waiting} thing${waiting === 1 ? " is" : "s are"} on the way.` : "";

  if (view.owned) {
    if (view.owned.saleClosesOn) return { title: "Your sale is under way.", detail: `It closes on the first of the month after ${view.owned.saleClosesOn}. Advance time to get there.`, go: { kind: "page", label: "Go to Portfolio", page: "Portfolio" } };
    return { title: "You own the building.", detail: "Advance month by month and read each statement. When to sell is your call.", go: { kind: "page", label: "Go to Portfolio", page: "Portfolio" } };
  }

  if (view.contract) {
    const c = view.contract;
    if (view.status.date === c.closingDate) return { title: "Closing day.", detail: "Close the purchase or walk away. Read what each one costs before you press.", go: desk("Offer and contract") };
    const clock = c.contingencyWaived ? `Closing is ${c.closingDate}.` : `Due diligence ends ${c.diligenceExpires}. Closing is ${c.closingDate}.`;
    const loan = view.loan.application ? "" : " You have not applied for the loan.";
    return { title: "You are under contract.", detail: `${clock} Reports can be ordered under Tasks.${loan} ${waitingText}`.trim(), go: desk("Tasks") };
  }

  if (!view.done.confidentialitySigned) return { title: "Sign the confidentiality agreement.", detail: "The broker then sends the offering memorandum, rent roll, trailing 12 months and tax bill.", go: desk("Tasks") };

  const hasPackage = view.documents.some((d) => d.document.kind === "offering-memorandum");
  if (!hasPackage) return { title: "The package is on its way.", detail: waitingText || "Advance time to receive it.", go: WAIT };

  const last = view.offers[view.offers.length - 1];
  if (last && last.response.kind === "counter") return { title: "The seller has countered.", detail: "Accept the counter, offer again, or pass.", go: desk("Offer and contract") };

  if (view.readyToOffer.ready) return { title: "You can make an offer.", detail: `${view.readyToOffer.reason} ${waitingText}`.trim(), go: desk("Offer and contract") };

  const open = view.readyToOffer.steps.find((s) => !s.done);
  const tab: DeskTab = open && open.where.startsWith("Tasks") ? "Tasks" : open && open.where.startsWith("Underwriting") ? "Underwriting" : "Documents";
  if (view.underwriting.length === 0) {
    return { title: "Read the package, then build your underwriting.", detail: `The offering memorandum is the broker's sales document. The rent roll, trailing 12 months and tax bill come from the seller and the county. ${waitingText}`.trim(), go: desk("Documents") };
  }
  return { title: open ? `Next: ${open.label.charAt(0).toLowerCase()}${open.label.slice(1)}.` : "Keep going.", detail: open ? `Where: ${open.where}.` : "", go: desk(tab) };
}
