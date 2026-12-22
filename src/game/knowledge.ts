/**
 * KNOWLEDGE: what each actor has been told, by whom and when.
 *
 * Knowledge is kept per actor, not just for the player. Lenders underwrite
 * their own numbers, rival buyers bid on their own assumptions, and the
 * planned debt-broker role needs the same separation.
 *
 * THE ONE DOOR. `buildPropertyView` is the only function that produces what
 * a screen or the Excel export may display. It returns a deep copy that is
 * frozen, so a view can never hold a reference back into game state.
 * Do not add a second way of handing property data to the screens.
 */
import type { CalendarDate } from "../engine/calendarDate";
import type { Claim, ClaimValue, SourceKind } from "../sim/claims";

declare const viewBrand: unique symbol;

export type ActorId = string & { readonly __brand: "ActorId" };
export const PLAYER = "player" as ActorId;

/** One claim, as held by one actor. */
export interface KnownClaim {
  readonly claim: Claim;
  /** The game date on which this actor received it. */
  readonly learnedOn: CalendarDate;
}

export interface KnowledgeStore {
  readonly byActor: Readonly<Record<string, readonly KnownClaim[]>>;
}

export const emptyKnowledge: KnowledgeStore = { byActor: {} };

/** Record that an actor received a claim. Returns a new store; the old one is unchanged. */
export function learn(
  store: KnowledgeStore,
  actor: ActorId,
  claim: Claim,
  learnedOn: CalendarDate,
): KnowledgeStore {
  const existing = store.byActor[actor] ?? [];
  if (existing.some((known) => known.claim.id === claim.id)) return store;
  return { byActor: { ...store.byActor, [actor]: [...existing, { claim, learnedOn }] } };
}

/** What a screen is allowed to show about one claim. */
export interface ClaimView {
  readonly id: string;
  readonly subject: string;
  readonly value: ClaimValue;
  readonly unit: string | null;
  readonly sourceKind: SourceKind;
  readonly sourceName: string;
  readonly documentId: string | null;
  readonly asOf: string;
  readonly learnedOn: string;
}

/** Everything one actor has been told about one property. Screens receive only this. */
export interface PropertyView {
  readonly [viewBrand]: true;
  readonly propertyId: string;
  readonly actor: string;
  readonly claims: readonly ClaimView[];
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export function buildPropertyView(store: KnowledgeStore, actor: ActorId, propertyId: string): PropertyView {
  const known = (store.byActor[actor] ?? []).filter((k) => k.claim.propertyId === propertyId);
  // Each field is copied out by name. Nothing is spread or passed through,
  // so a field added to Claim later does not reach the screens by accident.
  const claims: ClaimView[] = known.map(({ claim, learnedOn }) => ({
    id: claim.id,
    subject: claim.subject,
    value: claim.value,
    unit: claim.unit,
    sourceKind: claim.source.kind,
    sourceName: claim.source.name,
    documentId: claim.source.documentId,
    asOf: claim.asOf,
    learnedOn,
  }));
  const view = { propertyId, actor, claims };
  return deepFreeze(structuredClone(view)) as unknown as PropertyView;
}
