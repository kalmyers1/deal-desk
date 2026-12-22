/**
 * TRUTH: what is real about a property.
 *
 * Only the simulation may hold these values. Screens and the Excel export
 * never receive them: they receive knowledge views built in
 * src/game/knowledge.ts. This is the most important architectural rule in
 * the project (SPEC section 3), enforced three ways:
 *   1. dependency-cruiser forbids src/ui and src/excel from importing src/sim.
 *   2. PropertyTruth carries a brand, so it cannot be passed where a view is expected.
 *   3. tests/truthBoundary.test.ts plants marker values and fails if any reaches a view.
 *
 * Phase 0 skeleton. Fields follow SPEC section 6 ("Property truth") and are
 * filled out by the generator in Phases 2 and 3.
 */
import type { CalendarDate } from "../engine/calendarDate";

declare const truthBrand: unique symbol;

export type PropertyId = string & { readonly __brand: "PropertyId" };
export type AssetType = "multifamily" | "industrial" | "retail" | "office";
export type SellerType = "individual" | "family" | "institution" | "lender" | "developer";

export interface SellerTruth {
  readonly type: SellerType;
  readonly reasonForSelling: string;
  /** The lowest price the seller will really accept. Never shown. */
  readonly trueMinimumPrice: number;
  /** 0 (none) to 1 (must sell now). Never shown. */
  readonly timePressure: number;
}

export interface TenantTruth {
  readonly name: string;
  readonly monthlyRent: number;
  readonly leaseEnd: CalendarDate;
  /** What the tenant actually plans to do at expiry. Never shown. */
  readonly intention: "renew" | "leave" | "undecided";
  readonly isPaying: boolean;
}

export interface ConditionTruth {
  readonly kind: "physical" | "legal" | "environmental" | "title";
  readonly description: string;
  /** Cost to cure in dollars, if any. */
  readonly costToCure: number;
}

export interface PropertyTruth {
  readonly [truthBrand]: true;
  readonly id: PropertyId;
  readonly name: string;
  readonly submarketId: string;
  readonly assetType: AssetType;
  readonly yearBuilt: number;
  readonly buildingSf: number;
  readonly landSf: number;
  readonly tenants: readonly TenantTruth[];
  /** Real net operating income for each of the last 24 months, oldest first. */
  readonly monthlyNoiHistory: readonly number[];
  readonly conditions: readonly ConditionTruth[];
  readonly seller: SellerTruth;
}

/** The only way to make a PropertyTruth, so the brand cannot be skipped. */
export function makePropertyTruth(fields: Omit<PropertyTruth, typeof truthBrand>): PropertyTruth {
  return fields as PropertyTruth;
}
