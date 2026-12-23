/**
 * The canary test for the truth/knowledge rule (SPEC section 3).
 *
 * Every value in a test property's truth is a unique marker. The test then
 * builds what a screen would receive and fails if any marker is in it.
 * A second test proves the detector works, by leaking on purpose.
 *
 * This test grows with the game: from Phase 2 on it also runs against every
 * view-producing function and against the Excel export.
 */
import { describe, expect, it } from "vitest";
import { parseDate } from "../src/engine/calendarDate";
import { act, newSession, view as gameView } from "../src/game";
import { PLAYER, buildPropertyView, emptyKnowledge, learn } from "../src/game/knowledge";
import type { ActorId, PropertyView } from "../src/game/knowledge";
import type { Claim } from "../src/sim/claims";
import { makePropertyTruth } from "../src/sim/truth";
import type { PropertyId, PropertyTruth } from "../src/sim/truth";
import { storyPoints } from "../src/ui/scene/story";
import { subjectState } from "../src/ui/scene/subject";
import { playToClosing, playToContract } from "./helpers/play";

const propertyId = "prop-test-1" as PropertyId;

const truth: PropertyTruth = makePropertyTruth({
  id: propertyId,
  name: "CANARY-NAME-7f3a",
  submarketId: "CANARY-SUBMARKET-91bc",
  assetType: "multifamily",
  yearBuilt: 918273,
  buildingSf: 7654321.25,
  landSf: 8765432.5,
  tenants: [
    {
      name: "CANARY-TENANT-55d0",
      monthlyRent: 4455667.75,
      leaseEnd: parseDate("2031-07-19"),
      intention: "leave",
      isPaying: false,
    },
  ],
  monthlyNoiHistory: [3344556.5, 3344557.5, 3344558.5],
  conditions: [{ kind: "environmental", description: "CANARY-CONDITION-c2e9", costToCure: 6677889.5 }],
  seller: {
    type: "family",
    reasonForSelling: "CANARY-REASON-0ab4",
    trueMinimumPrice: 17123456.75,
    timePressure: 0.918273645,
  },
});

/** Every string and number anywhere inside a value, except the property id (which is public). */
function markers(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string" || typeof value === "number") {
    if (value !== propertyId && value !== "multifamily") found.push(String(value));
  } else if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) markers(child, found);
  }
  return found;
}

function leaks(sentToScreen: unknown): string[] {
  const text = JSON.stringify(sentToScreen);
  return markers(truth).filter((marker) => text.includes(marker));
}

// What the broker tells the player: rounded, partial, and silent on the seller's position.
const brokerClaim: Claim = {
  id: "claim-1",
  propertyId,
  subject: "income.noiTrailing12",
  value: 40000000,
  unit: "USD/year",
  source: { kind: "broker", name: "Offering memorandum", documentId: "doc-om" },
  asOf: parseDate("2026-12-31"),
};
const tourClaim: Claim = {
  id: "claim-2",
  propertyId,
  subject: "roof.visibleCondition",
  value: "Ponding near the northeast drain",
  unit: null,
  source: { kind: "tour", name: "Your site visit", documentId: null },
  asOf: parseDate("2027-01-14"),
};
const lender = "lender-1" as ActorId;

describe("truth never reaches the screens", () => {
  const afterOm = learn(emptyKnowledge, PLAYER, brokerClaim, parseDate("2027-01-05"));
  const afterTour = learn(afterOm, PLAYER, tourClaim, parseDate("2027-01-14"));
  const store = learn(afterTour, lender, brokerClaim, parseDate("2027-01-20"));

  it("has markers to look for", () => {
    expect(markers(truth).length).toBeGreaterThanOrEqual(15);
  });

  it("a property view contains no truth marker", () => {
    const view = buildPropertyView(store, PLAYER, propertyId);
    expect(view.claims).toHaveLength(2);
    expect(leaks(view)).toEqual([]);
  });

  it("the detector catches a leak when one is made on purpose", () => {
    const view = buildPropertyView(store, PLAYER, propertyId);
    const leaky = { ...view, seller: truth.seller };
    expect(leaks(leaky)).toContain("17123456.75");
    expect(leaks({ view, note: `Tenant ${truth.tenants[0]!.name} plans to leave` })).toContain("CANARY-TENANT-55d0");
  });

  it("each actor sees only what that actor was told", () => {
    const lenderView = buildPropertyView(store, lender, propertyId);
    expect(lenderView.claims.map((c) => c.id)).toEqual(["claim-1"]);
    expect(lenderView.claims[0]!.learnedOn).toBe("2027-01-20");
    expect(buildPropertyView(store, "rival-1" as ActorId, propertyId).claims).toEqual([]);
  });

  it("a view is a frozen copy with no way back into game state", () => {
    const view = buildPropertyView(store, PLAYER, propertyId);
    expect(Object.isFrozen(view)).toBe(true);
    expect(Object.isFrozen(view.claims)).toBe(true);
    expect(Object.isFrozen(view.claims[0])).toBe(true);
    expect(() => {
      (view.claims[0] as { value: unknown }).value = 1;
    }).toThrow();
    expect(store.byActor[PLAYER]![0]!.claim.value).toBe(40000000);
  });

  it("learning the same claim twice does not duplicate it", () => {
    expect(learn(store, PLAYER, brokerClaim, parseDate("2027-02-01"))).toBe(store);
  });

  it("the type system refuses truth where a view is expected", () => {
    const showOnScreen = (view: PropertyView) => view.propertyId;
    // @ts-expect-error PropertyTruth is not a PropertyView. If this line stops erroring, the brand is broken.
    const attempt = () => showOnScreen(truth);
    expect(typeof attempt).toBe("function");
  });
});

/**
 * The 3D scene (Phase 2.5). The building is drawn from `subjectState`, which
 * reads only the facts in the player's view. These tests play the real deal:
 * a window may change only when a document the player holds says so.
 */
describe("the 3D building shows only what the player has been told", () => {
  it("before the package it knows a unit count and nothing about any unit", () => {
    const state = subjectState(gameView(newSession("canary-scene")));
    expect(state.units.length).toBeGreaterThan(0);
    expect(new Set(state.units)).toEqual(new Set(["unknown"]));
    expect(state.board).toBe("for-sale");
  });

  it("with the rent roll, every unit is the seller's claim: no unit is marked differently from the others", () => {
    let s = newSession("canary-scene");
    s = act(s, { type: "signConfidentiality" });
    s = act(s, { type: "advance", to: "event" });
    expect(new Set(subjectState(gameView(s)).units)).toEqual(new Set(["claimed"]));
    // Still true under contract, until a report says otherwise.
    const contract = subjectState(gameView(playToContract({ seed: "canary-scene" })));
    expect(new Set(contract.units)).toEqual(new Set(["claimed"]));
    expect(contract.board).toBe("under-contract");
  });

  it("units change only once the lease audit is in the player's documents", () => {
    const withAudit = gameView(playToClosing({ seed: "canary-scene" }));
    expect(withAudit.documents.some((d) => d.document.id === "lease-audit")).toBe(true);
    const marks = subjectState(withAudit).units;
    expect(marks.every((m) => m === "confirmed" || m === "unpaid")).toBe(true);
    const without = subjectState(gameView(playToClosing({ seed: "canary-scene", diligence: false, retrade: false })));
    expect(new Set(without.units)).toEqual(new Set(["claimed"]));
    expect(without.board).toBe("yours");
  });

  it("the replay shows each past day with only what was known by that day", () => {
    const now = gameView(playToClosing({ seed: "canary-scene" }));
    const stops = storyPoints(now);
    const audit = now.documents.find((d) => d.document.id === "lease-audit")!.receivedOn;
    expect(stops[0]!.label).toBe("Listed");
    expect(new Set(stops[0]!.state.units)).toEqual(new Set(["unknown"]));
    for (const stop of stops) {
      // No stop before the audit arrived may show what the audit found.
      if (stop.date < audit) expect(stop.state.units.every((m) => m === "unknown" || m === "claimed")).toBe(true);
    }
    // Dates never run backwards, and the last stop's cash is the cash in the status bar.
    for (let i = 1; i < stops.length; i++) expect(stops[i]!.date >= stops[i - 1]!.date).toBe(true);
    expect(stops[stops.length - 1]!.cash).toBeCloseTo(now.status.cash, 2);
  });
});
