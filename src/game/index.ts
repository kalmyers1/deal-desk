/**
 * The game layer's public face. Screens and the Excel layer import ONLY this
 * file (enforced by dependency-cruiser), and it hands them three things:
 *
 *   a Session   an opaque handle. Its contents cannot be read from outside.
 *   act()       the only way to change a game.
 *   view()      the only way to look at one: what the player knows, nothing more.
 *
 * A saved game is the seed plus the list of actions taken. Loading replays
 * them, so a save cannot disagree with the rules.
 */
import { z } from "zod";
import { applyAction, newGame } from "./rules";
import { RuleError } from "./state";
import type { Action, GameState } from "./state";
import { buildView } from "./view";
import type { GameView } from "./view";

declare const sessionBrand: unique symbol;
export interface Session {
  readonly [sessionBrand]: true;
}

interface SessionInside {
  readonly state: GameState;
  readonly actions: readonly Action[];
  view: GameView | null;
}

const inside = (session: Session) => session as unknown as SessionInside;
const wrap = (state: GameState, actions: readonly Action[]): Session => ({ state, actions, view: null }) as unknown as Session;

export function newSession(seed: string): Session {
  if (!seed.trim()) throw new RuleError("A game needs a seed: any word or number.");
  return wrap(newGame(seed.trim()), []);
}

/** Applies one action. Throws RuleError, with a message for the player, when the action is not allowed. */
export function act(session: Session, action: Action): Session {
  const s = inside(session);
  return wrap(applyAction(s.state, action), [...s.actions, action]);
}

export function view(session: Session): GameView {
  const s = inside(session);
  s.view ??= buildView(s.state);
  return s.view;
}

export const SAVE_VERSION = 1;
export interface SaveFile {
  readonly format: "deal-desk-save";
  readonly version: number;
  readonly seed: string;
  readonly actions: readonly Action[];
}

const saveSchema = z.object({
  format: z.literal("deal-desk-save"),
  version: z.number().int(),
  seed: z.string().min(1),
  actions: z.array(z.object({ type: z.string() }).loose()),
});

export function toSave(session: Session): SaveFile {
  const s = inside(session);
  return { format: "deal-desk-save", version: SAVE_VERSION, seed: s.state.seed, actions: s.actions };
}

/** Rebuilds a game by replaying its actions. Refuses saves from a newer version rather than guessing. */
export function fromSave(data: unknown): Session {
  const parsed = saveSchema.safeParse(data);
  if (!parsed.success) throw new RuleError("This is not a Deal Desk save file.");
  if (parsed.data.version > SAVE_VERSION) throw new RuleError(`This save was made by a newer version of the game (save version ${parsed.data.version}; this build reads up to ${SAVE_VERSION}).`);
  let session = newSession(parsed.data.seed);
  for (const action of parsed.data.actions as unknown as Action[]) session = act(session, action);
  return session;
}

export { RuleError, DILIGENCE_ITEMS } from "./state";
export type { Action, Committee, CommitteeItem, DiligenceId, JournalEntry, OfferRecord, Outcome, SaleResult } from "./state";
export type { GameView, StatementMonth, StatusBar, UnderwritingView } from "./view";
export type { PostMortem, BridgeStep, LabelledReturn, LineComparison, ClueReview } from "./postMortem";
export type { ModelCheck, Comparison } from "./modelCheck";
export type { LedgerEntry, LedgerCategory } from "./ledger";
export { LEDGER_CATEGORIES } from "./ledger";
export type { ClaimView } from "./knowledge";
export type { BankTerms } from "./lender";
export { FIELDS, FIELD_BY_KEY, MAX_HOLD_YEARS, validateSubmission } from "./submission";
export type { FieldProblem, Submission, SubmissionField, SubmissionValue, UnitMix } from "./submission";
export type { OfferTerms } from "../sim/seller";
