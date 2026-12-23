/**
 * The deal as a list of stops, oldest first, for the replay on the map.
 *
 * Every stop is built from the player's own records: the dates on their
 * documents, their contract, their monthly statements and their cash ledger.
 * A stop shows the building with only the facts the player held by that day
 * (every fact carries the day it was learned), so stepping back shows what was
 * known then, not what is known now. Nothing is forecast and nothing is
 * calculated beyond adding up the ledger, which is how cash is defined.
 */
import type { GameView } from "../../game";
import { subjectState, unitMarks } from "./subject";
import type { Board, SubjectState } from "./subject";

export interface StoryPoint {
  readonly label: string;
  readonly date: string;
  /** Cash at the end of that day: the cash ledger added up to it. */
  readonly cash: number;
  readonly detail: string;
  readonly state: SubjectState;
}

const dollars = (value: number) => `${value < 0 ? "-" : ""}$${Math.abs(Math.round(value)).toLocaleString("en-US")}`;

export function storyPoints(view: GameView): StoryPoint[] {
  const cashEntries = view.ledger.filter((e) => e.account === "cash");
  const cashOn = (date: string) => cashEntries.reduce((sum, e) => (e.date <= date ? sum + e.cents : sum), 0) / 100;
  const points: StoryPoint[] = [];
  const stop = (label: string, date: string, detail: string, board: Board, facts = view.facts.filter((f) => f.learnedOn <= date)) =>
    points.push({ label, date, cash: cashOn(date), detail, state: { units: unitMarks(facts), board, visitors: 0 } });
  const received = (kind: string) => view.documents.find((d) => d.document.kind === kind)?.receivedOn;

  // At the listing the player has the teaser and nothing else, even if the package arrived later the same day.
  const teaser = view.documents.find((d) => d.document.kind === "teaser");
  if (teaser)
    stop(
      "Listed",
      teaser.receivedOn,
      view.listing.askingPrice ? `Asking ${dollars(view.listing.askingPrice)}.` : "",
      "for-sale",
      view.facts.filter((f) => f.documentId === teaser.document.id),
    );
  const memorandum = received("offering-memorandum");
  if (memorandum) stop("Package received", memorandum, "The seller's package lists every apartment. Nothing in it is checked yet.", "for-sale");
  const signedOn = view.contract?.signedOn;
  if (signedOn && view.contract) stop("Under contract", signedOn, `Price ${dollars(view.contract.price)}.`, "under-contract");

  if (view.owned) {
    stop("Bought", view.owned.closedOn, `Price ${dollars(view.owned.price)}, loan ${dollars(view.owned.loanAmount)}.`, "yours");
    for (const month of view.owned.statements) {
      // The month's date is the last day the ledger recorded something for it.
      const dates = view.ledger.filter((e) => e.ownershipMonth === month.month).map((e) => e.date);
      if (dates.length === 0) continue;
      const date = dates.reduce((a, b) => (a > b ? a : b));
      const notes = month.notes.length ? ` ${month.notes.join(". ")}.` : "";
      stop(`Month ${month.month} of ownership`, date, `Collected ${dollars(month.income)}. Cash flow ${dollars(month.cashFlow)} after expenses, loan payments and capital.${notes}`, "yours");
    }
    if (view.sale) stop("Sold", view.sale.closedOn, `Price ${dollars(view.sale.price)} after ${view.sale.holdMonths} months.`, "sold");
  }
  if (!view.sale) points.push({ label: "Today", date: view.status.date, cash: view.status.cash, detail: `Stage: ${view.stage}.`, state: subjectState(view) });
  return points;
}
