/**
 * Moments: a short card when a step of the deal lands. Signing, the package
 * arriving, the seller's answer, closing, the sale.
 *
 * A moment is worked out from the view before and after one action, so it can
 * only say what the game has just told the player. It never blocks play: the
 * next action replaces it, and Dismiss or Escape removes it.
 */
import { useEffect } from "react";
import type { GameView } from "../game";
import { usd } from "./format";
import type { Go } from "./nextStep";

export interface Moment {
  readonly stamp: string;
  readonly tone: "move" | "done" | "risk" | "info";
  readonly title: string;
  readonly lines: readonly string[];
  /** Sheets of paper drawn behind the stamp: one for a letter, more for a package. */
  readonly sheets: number;
  readonly go: Go | null;
}

const desk = (tab: "Documents" | "Offer and contract" | "Tasks"): Go => ({ kind: "page", label: `Go to ${tab}`, page: "Deal Desk", tab });

export function momentBetween(before: GameView, after: GameView): Moment | null {
  if (before.seed !== after.seed) return null;
  const held = new Set(before.documents.map((d) => d.document.id));
  const arrived = after.documents.filter((d) => !held.has(d.document.id));

  if (after.sale && !before.sale) {
    return {
      stamp: "Sold",
      tone: "done",
      title: `Sold for ${usd(after.sale.price)}.`,
      lines: [`You held the building for ${after.sale.holdMonths} months.`, "The post-mortem shows what you underwrote beside what happened."],
      sheets: 1,
      go: { kind: "page", label: "Read the post-mortem", page: "Journal" },
    };
  }
  if (after.outcome && !before.outcome) {
    return {
      stamp: after.outcome === "no-deal" ? "No deal" : "Out of cash",
      tone: "risk",
      title: after.outcome === "no-deal" ? "The deal is over." : "You are out of cash.",
      lines: ["The Journal has the record of what happened."],
      sheets: 1,
      go: { kind: "page", label: "Open the Journal", page: "Journal" },
    };
  }
  if (after.owned && !before.owned) {
    return {
      stamp: "Closed",
      tone: "done",
      title: `${after.listing.name} is yours.`,
      lines: [`You closed at ${usd(after.owned.price)} with a loan of ${usd(after.owned.loanAmount)}.`, "The first month's results post a month from now."],
      sheets: 2,
      go: { kind: "page", label: "Go to Portfolio", page: "Portfolio" },
    };
  }
  if (after.owned?.saleClosesOn && !before.owned?.saleClosesOn) {
    return { stamp: "Listed", tone: "move", title: "Your building is on the market.", lines: [`The sale closes on the first of the month after ${after.owned.saleClosesOn}.`], sheets: 1, go: null };
  }
  if (after.offers.length > before.offers.length) {
    const offer = after.offers[after.offers.length - 1]!;
    const r = offer.response;
    const stamp = r.kind === "accept" ? "Accepted" : r.kind === "counter" ? "Countered" : "Declined";
    const lines = [`You offered ${usd(offer.terms.price)}.`, r.message];
    if (r.kind === "counter") lines.push(`The seller's counter: ${usd(r.price)}.`);
    if (after.contract && !before.contract) lines.push(`${usd(after.contract.deposit)} of earnest money went into escrow. Due diligence ends ${after.contract.diligenceExpires}.`);
    return { stamp, tone: r.kind === "accept" ? "done" : r.kind === "counter" ? "move" : "risk", title: "The seller has answered.", lines, sheets: 1, go: desk(after.contract ? "Tasks" : "Offer and contract") };
  }
  if (after.contract && !before.contract) {
    return {
      stamp: "Under contract",
      tone: "done",
      title: "You are under contract.",
      lines: [`${usd(after.contract.deposit)} of earnest money went into escrow. Due diligence ends ${after.contract.diligenceExpires}.`],
      sheets: 1,
      go: desk("Tasks"),
    };
  }
  if (after.done.confidentialitySigned && !before.done.confidentialitySigned) {
    return {
      stamp: "Signed",
      tone: "move",
      title: "Confidentiality agreement signed.",
      lines: arrived.length ? [`The broker sent ${arrived.length} document${arrived.length === 1 ? "" : "s"}:`, ...arrived.map((d) => d.document.title)] : ["The broker is sending the package."],
      sheets: Math.max(1, Math.min(4, arrived.length)),
      go: desk("Documents"),
    };
  }
  if (arrived.length > 0) {
    return {
      stamp: "Received",
      tone: "info",
      title: arrived.length === 1 ? "A document has arrived." : `${arrived.length} documents have arrived.`,
      lines: arrived.map((d) => `${d.document.title}, from ${d.document.from}`),
      sheets: Math.min(4, arrived.length),
      go: desk("Documents"),
    };
  }
  const booked: [boolean, string][] = [
    [after.done.toured && !before.done.toured, "Tour booked. Your notes arrive after the walk-through."],
    [after.done.assessorCalled && !before.done.assessorCalled, "Call placed to the county assessor. Your notes arrive after the call."],
    [after.done.quoteRequested && !before.done.quoteRequested, "Quote requested from the bank."],
  ];
  const line = booked.find(([happened]) => happened)?.[1];
  if (line) return { stamp: "Booked", tone: "move", title: line, lines: after.pending.map((p) => `${p.label}: due ${p.dueOn}`), sheets: 1, go: null };
  return null;
}

export function MomentCard({ moment, onGo, onDismiss }: { moment: Moment; onGo: (go: Go) => void; onDismiss: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);
  return (
    <aside className="moment" data-tone={moment.tone} role="status" aria-label="What just happened">
      <div className="moment-art" aria-hidden="true">
        {Array.from({ length: moment.sheets }, (_, i) => (
          <span key={i} className="moment-sheet" style={{ animationDelay: `${i * 90}ms`, transform: `translate(${i * 7}px, ${i * -5}px) rotate(${(i - (moment.sheets - 1) / 2) * 4}deg)` }} />
        ))}
        <span className="moment-stamp">{moment.stamp}</span>
      </div>
      <div className="moment-text">
        <strong>{moment.title}</strong>
        {moment.lines.map((line) => (
          <span key={line} className="detail">
            {line}
          </span>
        ))}
        <div className="actions">
          {moment.go ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                onGo(moment.go!);
                onDismiss();
              }}
            >
              {moment.go.kind === "page" && moment.go.page === "Deal Desk" ? `Show me: ${moment.go.tab}` : moment.go.label === "Go to Portfolio" ? "Show me the Portfolio" : moment.go.label}
            </button>
          ) : null}
          <button type="button" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </aside>
  );
}
