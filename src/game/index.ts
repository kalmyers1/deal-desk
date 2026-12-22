/**
 * The game layer: player state, actions, rules and the cash ledger.
 * Screens import from here and never from src/sim.
 *
 * Phase 0 holds only the knowledge store and the view builder.
 */
export { PLAYER, buildPropertyView, emptyKnowledge, learn } from "./knowledge";
export type { ActorId, ClaimView, KnowledgeStore, KnownClaim, PropertyView } from "./knowledge";
