/**
 * What the listed building may show in the 3D scene.
 *
 * Built only from the player's view: the facts (claims) the player holds, the
 * stage of the deal and what is on its way. Each mark on the building is a
 * statement the player has read, with who made it. Nothing here is the truth
 * about the property, and nothing here is calculated.
 */
import type { GameView } from "../../game";

/**
 * unknown    the player knows the unit exists and nothing else
 * claimed    the seller's rent roll lists it as rented
 * confirmed  the player's lease audit found it paying
 * unpaid     the player's lease audit found no rent coming in
 */
export type UnitMark = "unknown" | "claimed" | "confirmed" | "unpaid";

export type Board = "for-sale" | "under-contract" | "yours" | "selling" | "sold" | "none";

export interface SubjectState {
  readonly units: readonly UnitMark[];
  readonly board: Board;
  /** People working for the player at the property: one vehicle for each thing on its way, four at most. */
  readonly visitors: number;
}

export const BOARD_TEXT: Record<Board, string> = {
  "for-sale": "FOR SALE",
  "under-contract": "UNDER CONTRACT",
  yours: "YOURS",
  selling: "FOR SALE",
  sold: "SOLD",
  none: "",
};

const BOARDS: Record<GameView["stage"], Board> = {
  Listed: "for-sale",
  "Reviewing the package": "for-sale",
  Negotiating: "for-sale",
  "Under contract": "under-contract",
  Owned: "yours",
  Selling: "selling",
  Sold: "sold",
  "No deal": "for-sale",
  "Out of cash": "none",
};

/** One mark per unit, from a set of facts the player holds. Pass fewer facts to see what an earlier day showed. */
export function unitMarks(facts: GameView["facts"]): UnitMark[] {
  const fact = (subject: string) => facts.find((f) => f.subject === subject)?.value;
  const listed = facts.flatMap((f) => /^rentroll\.unit\.(.+)\.rent$/.exec(f.subject)?.[1] ?? []);
  const count = typeof fact("facts.units") === "number" ? (fact("facts.units") as number) : listed.length;
  return listed.length > 0
    ? listed.map((unit) => {
        const audited = fact(`leaseAudit.unit.${unit}.paying`);
        return audited === true ? "confirmed" : audited === false ? "unpaid" : "claimed";
      })
    : Array.from({ length: count }, () => "unknown" as const);
}

export function subjectState(view: GameView): SubjectState {
  const working = view.outcome === null && view.owned === null ? view.pending.length : 0;
  return { units: unitMarks(view.facts), board: BOARDS[view.stage], visitors: Math.min(4, working) };
}

/** A legend line for each mark that is on the building now. Words carry the meaning; the scene repeats it. */
export function subjectLegend(state: SubjectState): string[] {
  const has = (mark: UnitMark) => state.units.includes(mark);
  const lines: string[] = [];
  if (has("unknown")) lines.push("Grey windows: the teaser gives a unit count and nothing more.");
  if (has("claimed")) lines.push("Dim lit windows: the seller's rent roll lists the unit as rented. Nobody has checked.");
  if (has("confirmed")) lines.push("Bright windows: your lease audit found the unit paying.");
  if (has("unpaid")) lines.push("Dark windows: your lease audit found no rent coming in.");
  if (state.visitors > 0) lines.push(`Vans at the curb: ${state.visitors === 1 ? "one thing is" : "things are"} on the way to you.`);
  return lines;
}
