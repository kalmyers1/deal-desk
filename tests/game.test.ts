/**
 * Phase 2 rules: one complete deal, played through the public game API only
 * (newSession, act, view), exactly as the screens use it.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { underwrite } from "../src/engine";
import {
  act,
  fromSave,
  newSession,
  RuleError,
  toSave,
  view,
} from "../src/game";
import type { GameView, Session } from "../src/game";
import { toUnderwritingInputs } from "../src/game/submission";
import { ledgerDealFlows } from "../src/game/postMortem";
import { applyAction, loanSchedule, newGame, world } from "../src/game/rules";
import { acceptancePrice } from "../src/sim/seller";
import {
  answerCommittee,
  baseSubmission,
  baseTerms,
  doAll,
  playToClosing,
  playToContract,
  playToSale,
  withCorrectResults,
} from "./helpers/play";

const cents = (v: GameView, account: "cash" | "escrow") =>
  v.ledger
    .filter((e) => e.account === account)
    .reduce((t, e) => t + e.cents, 0);
const MIX = [
  { name: "1BR" as const, units: 5, averageSf: 646 },
  { name: "2BR" as const, units: 2, averageSf: 897.5 },
];

function expectRule(fn: () => unknown, pattern: RegExp) {
  expect(fn).toThrow(RuleError);
  expect(fn).toThrow(pattern);
}

describe("a complete deal", () => {
  const sold = playToSale();
  const v = view(sold);

  it("runs from teaser to post-mortem", () => {
    expect(v.stage).toBe("Sold");
    expect(v.sale).not.toBeNull();
    expect(v.postMortem).not.toBeNull();
    expect(v.underwriting[0]!.route).toBe("excel");
  });

  it("the ledger reconciles: balances are the sum of entries, escrow is empty, cash matches the status bar", () => {
    expect(cents(v, "escrow")).toBe(0);
    expect(cents(v, "cash") / 100).toBeCloseTo(v.status.cash, 2);
    expect(
      v.ledger.every((e) => Number.isInteger(e.cents) && e.cents !== 0),
    ).toBe(true);
    expect(v.ledger.map((e) => e.seq)).toEqual(v.ledger.map((_, i) => i + 1));
  });

  it("at closing, sources equal uses to the cent", () => {
    const closing = view(playToClosing());
    const day = closing.owned!.closedOn;
    const of = (category: string) =>
      closing.ledger
        .filter(
          (e) =>
            e.date === day && e.account === "cash" && e.category === category,
        )
        .reduce((t, e) => t + e.cents, 0);
    const uses = -(of("Purchase price") + of("Closing costs") + of("Loan fee"));
    const sources =
      of("Loan proceeds") + of("Seller credit") + of("Earnest money");
    const cashFromBuyer = uses - sources;
    const before = closing.ledger
      .filter((e) => e.account === "cash" && e.date < day)
      .reduce((t, e) => t + e.cents, 0);
    expect(cents(closing, "cash")).toBe(before - cashFromBuyer);
    expect(cents(closing, "escrow")).toBe(0);
    const table = closing.documents.find(
      (d) => d.document.id === "closing-statement",
    )!.document.sections[0]!.table!;
    const total = table.rows[table.rows.length - 1]!;
    expect(total[1]).toBeCloseTo(total[2] as number, 2);
  });

  it("every month of operations in the ledger equals the simulation's month, line by line", () => {
    const { months } = world("test-seed");
    for (const row of v.owned!.statements) {
      const real = months[row.month - 1]!;
      expect(row.income).toBeCloseTo(real.effectiveGrossIncome, 1);
      expect(row.noi).toBeCloseTo(real.noi, 1);
      expect(-row.capital).toBeCloseTo(real.capital, 1);
      const period = loanSchedule(v.owned!.loanAmount).periods[row.month - 1]!;
      expect(-(row.loanInterest + row.loanPrincipal)).toBeCloseTo(
        period.payment,
        1,
      );
    }
    expect(v.owned!.statements).toHaveLength(v.sale!.holdMonths);
  });

  it("the deal's cash in the ledger adds up to the change in cash, apart from overhead", () => {
    const deal = v.ledger
      .filter((e) => e.account === "cash" && e.dealId !== null)
      .reduce((t, e) => t + e.cents, 0);
    const overhead = v.ledger
      .filter((e) => e.category === "Overhead")
      .reduce((t, e) => t + e.cents, 0);
    expect(cents(v, "cash")).toBe(75_000_000 + deal + overhead);
    expect(v.postMortem!.cash.fromDeal).toBeCloseTo(deal / 100, 2);
  });

  it("post-mortem: the steps add up exactly to actual minus underwritten", () => {
    const pm = v.postMortem!;
    const start = pm.bridge[0]!.unleveredIrrAfter!;
    const changes = pm.bridge.slice(1).reduce((t, s) => t + s.change!, 0);
    const actual = pm.returns.find((r) => r.label === "Actual")!;
    expect(start + changes).toBeCloseTo(actual.unleveredIrr!, 12);
    expect(pm.leverage.actual!).toBeCloseTo(
      actual.leveredIrr! - actual.unleveredIrr!,
      12,
    );
  });

  it("post-mortem: forecast and actual are compared on the same timing, and every return carries its timing", () => {
    const pm = v.postMortem!;
    expect(pm.returns.map((r) => r.timing)).toEqual([
      "annual",
      "monthly",
      "monthly",
    ]);
    const inputs = toUnderwritingInputs(baseSubmission(), MIX);
    const monthly = underwrite({ ...inputs, timing: "monthly" });
    expect(pm.returns[1]!.unleveredIrr).toBeCloseTo(
      monthly.unleveredIrr.irr.kind === "unique"
        ? monthly.unleveredIrr.irr.rate
        : NaN,
      12,
    );
  });

  it("post-mortem: shows the player's reasons back, lists clues with document and page, and gives one lesson", () => {
    const pm = v.postMortem!;
    expect(pm.reasons.reasonsForBuying).toContain("fair price");
    expect(pm.clues).toHaveLength(3);
    expect(
      pm.clues.every((c) =>
        c.clues.every((x) => x.document.length > 0 && x.page.length > 0),
      ),
    ).toBe(true);
    expect(pm.lesson.length).toBeGreaterThan(20);
    expect(pm.lines[0]!.difference).not.toBe(0);
    for (let i = 1; i < pm.lines.length; i++)
      expect(Math.abs(pm.lines[i - 1]!.difference)).toBeGreaterThanOrEqual(
        Math.abs(pm.lines[i]!.difference),
      );
  });
});

describe("saving and replaying", () => {
  it("a save is the seed and the actions, and loading it rebuilds the identical game", () => {
    const original = playToSale({ seed: "replay" });
    const text = JSON.stringify(toSave(original));
    const loaded = fromSave(JSON.parse(text));
    expect(view(loaded)).toEqual(view(original));
    expect(JSON.stringify(toSave(loaded))).toBe(text);
  });

  it("a different seed gives a different market", () => {
    expect(view(playToSale({ seed: "a" })).sale!.price).not.toBe(
      view(playToSale({ seed: "b" })).sale!.price,
    );
  });

  it("refuses files that are not saves, and saves from a newer version", () => {
    expectRule(() => fromSave({ hello: 1 }), /not a Deal Desk save/);
    expectRule(
      () =>
        fromSave({
          format: "deal-desk-save",
          version: 99,
          seed: "x",
          actions: [],
        }),
      /newer version/,
    );
  });

  it("property: for any seed, loan, hold and choices, replay is exact and the books balance at every stage", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          seed: fc
            .string({ minLength: 1, maxLength: 8 })
            .filter((s) => s.trim().length > 0),
          // The player has $750,000, so the scripted purchase needs a loan of roughly $430,000 or more to close.
          loan: fc.constantFrom(450_000, 560_000, 700_000),
          listAtMonth: fc.integer({ min: 10, max: 56 }),
          diligence: fc.boolean(),
          retrade: fc.boolean(),
        }),
        async (options) => {
          const s = playToSale(options);
          const v = view(s);
          expect(v.outcome).not.toBeNull();
          expect(cents(v, "escrow")).toBe(0);
          expect(cents(v, "cash") / 100).toBeCloseTo(v.status.cash, 2);
          const pm = v.postMortem!;
          const total = pm.bridge
            .slice(1)
            .reduce(
              (t, step) => t + (step.change ?? NaN),
              pm.bridge[0]!.unleveredIrrAfter ?? NaN,
            );
          if (!Number.isNaN(total))
            expect(total).toBeCloseTo(pm.returns[2]!.unleveredIrr!, 10);
          expect(view(fromSave(JSON.parse(JSON.stringify(toSave(s)))))).toEqual(
            v,
          );
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe("both traps can be found, and the false alarm can be cleared", () => {
  const reviewing = doAll(newSession("traps"), [
    { type: "signConfidentiality" },
  ]);
  const docs = (s: Session) =>
    new Map(view(s).documents.map((d) => [d.document.id, d.document]));

  it("before signing, the player has only the teaser", () => {
    expect([...docs(newSession("traps")).keys()]).toEqual(["teaser"]);
  });

  it("tax trap: the clue is in the package before any offer, and the assessor call is available before any offer", () => {
    const d = docs(reviewing);
    const bill = d.get("tax-bill")!.sections[0]!.table!;
    const assessed = bill.rows[0]![1] as number;
    expect(assessed).toBeLessThan(view(reviewing).listing.askingPrice! * 0.75);
    expect(
      d
        .get("offering-memorandum")!
        .sections.some((s) =>
          s.paragraphs.some((p) => p.includes("per the current bill")),
        ),
    ).toBe(true);
    const called = doAll(reviewing, [
      { type: "callAssessor" },
      { type: "advance", to: "event" },
    ]);
    expect(
      docs(called).get("assessor-call")!.sections[0]!.paragraphs.join(" "),
    ).toMatch(/revalued each year/);
  });

  it("non-paying unit: rent roll says fully occupied, the T-12 shows collections falling, and the lease audit confirms it", () => {
    const d = docs(reviewing);
    const roll = d.get("rent-roll")!.sections[0]!.table!;
    expect(roll.rows.slice(0, -1).every((r) => r[8] === "Occupied")).toBe(true);
    const t12 = d.get("t12")!.sections[0]!.table!;
    const rent = t12.rows[0]!.slice(1, 13) as number[];
    expect(rent[11]).toBeLessThan(rent[5]!);
    expect(rent[5]! - rent[11]!).toBe(1250);
    const contract = playToContract({ seed: "traps" });
    const audited = doAll(contract, [
      { type: "orderDiligence", item: "lease-audit" },
      { type: "advance", to: "event" },
    ]);
    const audit = view(audited).documents.find(
      (x) => x.document.id === "lease-audit",
    )!;
    expect(audit.findings).toEqual(["non-paying-unit"]);
    expect(audit.document.sections[0]!.paragraphs.join(" ")).toMatch(
      /no rent received/,
    );
  });

  it("a price reduction works with a real finding and fails without one", () => {
    const contract = playToContract({ seed: "traps" });
    const refused = act(contract, {
      type: "requestPriceReduction",
      amount: 20_000,
      findings: ["non-paying-unit"],
    });
    expect(view(refused).contract!.credit).toBe(0);
    expect(view(refused).journal.at(-1)!.text).toMatch(/refuses/);
    const audited = doAll(contract, [
      { type: "orderDiligence", item: "lease-audit" },
      { type: "advance", to: "event" },
    ]);
    const granted = act(audited, {
      type: "requestPriceReduction",
      amount: 50_000,
      findings: ["non-paying-unit"],
    });
    expect(view(granted).contract!.credit).toBe(7_750);
    const again = act(granted, {
      type: "requestPriceReduction",
      amount: 5_000,
      findings: ["non-paying-unit"],
    });
    expect(view(again).contract!.credit).toBe(7_750);
  });

  it("false alarm: the roof looks worn on the tour and the condition report clears it", () => {
    const toured = doAll(reviewing, [
      { type: "tour" },
      { type: "advance", to: "event" },
    ]);
    expect(
      docs(toured).get("tour-notes")!.sections[0]!.paragraphs.join(" "),
    ).toMatch(/roof looks weathered/);
    const contract = playToContract({ seed: "traps" });
    const reported = doAll(contract, [
      { type: "orderDiligence", item: "condition-report" },
      { type: "advance", to: "event" },
    ]);
    expect(
      docs(reported).get("condition-report")!.sections[0]!.paragraphs.join(" "),
    ).toMatch(/replaced in 2019/);
  });

  it("a player who skips the checks is told so in the post-mortem", () => {
    const careless = playToSale({
      seed: "traps",
      diligence: false,
      retrade: false,
      submission: {
        propertyTaxY1: 4488,
        propertyTaxY2: 4500,
        propertyTaxY3: 4500,
        propertyTaxY4: 4500,
        propertyTaxY5: 4500,
        propertyTaxY6: 4500,
      },
    });
    const pm = view(careless).postMortem!;
    expect(pm.clues[0]!.status).toMatch(/^Missed/);
    expect(pm.clues[1]!.status).toMatch(/^Missed/);
    expect(pm.clues[2]!.status).toMatch(/^Not checked/);
    expect(pm.verdict).toMatch(
      /missed the property tax reset and the unit that was not paying/,
    );
    expect(pm.lesson).toMatch(/property tax/);
  });
});

describe("what the player can see never includes the truth", () => {
  it("no view before the sale contains the seller's minimum, the acceptance price or the property's real value", () => {
    const { truth } = world("canary");
    const secrets = [
      truth.sellerMinimum,
      Math.round(truth.fairValue),
      Math.round(acceptancePrice(truth, baseTerms())),
    ].map(String);
    const stages = [
      newSession("canary"),
      doAll(newSession("canary"), [
        { type: "signConfidentiality" },
        { type: "tour" },
        { type: "advance", to: "event" },
      ]),
      playToContract({ seed: "canary" }),
      playToClosing({ seed: "canary" }),
    ];
    for (const s of stages) {
      const text = JSON.stringify(view(s));
      for (const secret of secrets) expect(text.includes(secret)).toBe(false);
      expect(text).not.toMatch(/sellerMinimum|fairValue|trueMinimum|"truth"/);
    }
  });

  it("the view is frozen", () => {
    const v = view(newSession("frozen"));
    expect(Object.isFrozen(v)).toBe(true);
    expect(Object.isFrozen(v.documents[0]!.document.sections)).toBe(true);
  });
});

describe("the seller", () => {
  const ready = (() => {
    let s = doAll(newSession("seller"), [{ type: "signConfidentiality" }]);
    s = act(s, {
      type: "submitUnderwriting",
      route: "excel",
      submission: withCorrectResults(
        baseSubmission({ purchasePrice: 1_290_000 }),
      ),
    });
    return answerCommittee(s);
  })();

  it("declines a low offer, counters a close one above his acceptance price, and comes down each round", () => {
    const { truth } = world("seller");
    const low = act(ready, {
      type: "submitOffer",
      terms: baseTerms({ price: 900_000 }),
    });
    expect(view(low).offers[0]!.response.kind).toBe("decline");
    const terms = baseTerms({ price: 1_050_000 });
    const threshold = acceptancePrice(truth, terms);
    let s = ready;
    const counters: number[] = [];
    for (let round = 1; round <= 3; round++) {
      s = act(s, { type: "submitOffer", terms });
      const response = view(s).offers.at(-1)!.response;
      expect(response.kind).toBe("counter");
      if (response.kind === "counter") counters.push(response.price);
    }
    expect(counters[0]!).toBeGreaterThan(counters[1]!);
    expect(counters[1]!).toBeGreaterThan(counters[2]!);
    expect(counters[2]!).toBeGreaterThan(threshold + 10_000);
    expectRule(
      () => act(s, { type: "submitOffer", terms }),
      /will not consider another offer/,
    );
    const accepted = act(s, { type: "acceptCounter" });
    expect(view(accepted).contract!.price).toBe(counters[2]);
  });

  it("weighs terms as well as price: the same price wins with cleaner terms and loses with weaker ones", () => {
    const price = 1_085_000;
    const weak = act(ready, {
      type: "submitOffer",
      terms: baseTerms({
        price,
        earnestMoney: 11_000,
        diligenceDays: 60,
        closingDays: 90,
      }),
    });
    expect(view(weak).offers[0]!.response.kind).toBe("counter");
    const strong = act(ready, {
      type: "submitOffer",
      terms: baseTerms({
        price,
        financingContingency: false,
        asIs: true,
        closingDays: 45,
      }),
    });
    expect(view(strong).offers[0]!.response.kind).toBe("accept");
  });

  it("an offer needs underwriting, committee answers, and a price no higher than was underwritten", () => {
    const fresh = doAll(newSession("seller"), [
      { type: "signConfidentiality" },
    ]);
    expectRule(
      () => act(fresh, { type: "submitOffer", terms: baseTerms() }),
      /Submit your underwriting/,
    );
    const submitted = act(fresh, {
      type: "submitUnderwriting",
      route: "excel",
      submission: withCorrectResults(baseSubmission()),
    });
    expectRule(
      () => act(submitted, { type: "submitOffer", terms: baseTerms() }),
      /investment committee/,
    );
    expectRule(
      () =>
        act(answerCommittee(submitted), {
          type: "submitOffer",
          terms: baseTerms({ price: 1_200_000 }),
        }),
      /above the \$1,100,000 you underwrote/,
    );
  });

  it("each offer freezes a record of the assumptions and the documents seen", () => {
    const s = playToContract({ seed: "seller" });
    const save = toSave(s);
    expect(save.actions.some((a) => a.type === "submitOffer")).toBe(true);
    expect(view(s).journal.some((j) => j.text.startsWith("Offer 1"))).toBe(
      true,
    );
  });
});

describe("the investment committee", () => {
  it("asks three to five questions from the player's own numbers, pushes once on a thin answer, and does not veto", () => {
    let s = doAll(newSession("ic"), [{ type: "signConfidentiality" }]);
    s = act(s, {
      type: "submitUnderwriting",
      route: "excel",
      submission: withCorrectResults(baseSubmission()),
    });
    const committee = view(s).committee!;
    expect(committee.items.length).toBeGreaterThanOrEqual(3);
    expect(committee.items.length).toBeLessThanOrEqual(5);
    expect(committee.items.some((q) => q.text.includes("$880,000"))).toBe(true);
    s = act(s, {
      type: "answerCommittee",
      answers: Object.fromEntries(
        committee.items.map((q) => [
          q.id,
          "It seemed reasonable to me overall.",
        ]),
      ),
    });
    expect(view(s).committee!.complete).toBe(false);
    expect(view(s).committee!.items.every((q) => q.followUp !== null)).toBe(
      true,
    );
    s = act(s, {
      type: "answerCommittee",
      answers: Object.fromEntries(
        committee.items.map((q) => [q.id, "It still seems reasonable to me."]),
      ),
    });
    expect(view(s).committee!.complete).toBe(true);
    expect(view(s).readyToOffer.ready).toBe(true);
  });
});

describe("deadlines and the deposit", () => {
  it("time never runs past the end of due diligence or the closing date without a decision", () => {
    let s = playToContract({ seed: "deadline" });
    const contract = view(s).contract!;
    for (let i = 0; i < 5 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "month" });
    expect(view(s).status.date).toBe(contract.diligenceExpires);
    expectRule(
      () => act(s, { type: "advance", to: "day" }),
      /due diligence period ends today/,
    );
    s = act(s, { type: "waiveContingency" });
    for (let i = 0; i < 5 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "month" });
    expect(view(s).status.date).toBe(contract.closingDate);
    expectRule(() => act(s, { type: "advance", to: "event" }), /closing day/);
  });

  it("walking away during due diligence returns the deposit; afterwards it is lost; report costs are lost either way", () => {
    const contract = doAll(playToContract({ seed: "deposit" }), [
      { type: "orderDiligence", item: "phase-1" },
    ]);
    expect(view(contract).status.committedCash).toBe(33_000);
    expect(view(contract).contract!.depositRefundable).toBe(true);
    const early = view(act(contract, { type: "walkAway" }));
    expect(early.status.cash).toBe(750_000 - 2_400);
    expect(early.outcome).toBe("no-deal");
    const late = view(
      doAll(contract, [{ type: "waiveContingency" }, { type: "walkAway" }]),
    );
    expect(late.status.cash).toBe(750_000 - 2_400 - 33_000);
    expect(late.status.committedCash).toBe(0);
  });

  it("one extension is granted and moves both dates; a second is refused", () => {
    const contract = playToContract({ seed: "deposit" });
    const before = view(contract).contract!;
    const once = act(contract, { type: "requestExtension" });
    expect(
      view(once).contract!.diligenceExpires > before.diligenceExpires,
    ).toBe(true);
    expect(view(once).contract!.closingDate > before.closingDate).toBe(true);
    const twice = act(once, { type: "requestExtension" });
    expect(view(twice).contract!.diligenceExpires).toBe(
      view(once).contract!.diligenceExpires,
    );
    expect(view(twice).journal.at(-1)!.text).toMatch(/refused/);
  });
});

describe("the bank", () => {
  it("lends the lesser of the two limits, on its own NOI, and here coverage is the limit that binds", () => {
    let s = doAll(playToContract({ seed: "bank" }), [
      { type: "applyForLoan", amount: 700_000 },
    ]);
    for (let i = 0; i < 10 && !view(s).loan.commitment; i++)
      s = act(s, { type: "advance", to: "event" });
    const v = view(s);
    const commitment = v.loan.commitment!;
    expect(commitment.amount).toBeLessThan(700_000);
    expect(commitment.amount).toBeLessThan(
      v.loan.terms.maxLtv * v.contract!.price,
    );
    const doc = v.documents.find(
      (d) => d.document.id === "loan-commitment",
    )!.document;
    expect(
      doc.sections.some((x) => x.paragraphs.some((p) => p.includes("LESSER"))),
    ).toBe(true);
    const bankNoi = doc.sections[1]!.table!.rows.at(-1)![1] as number;
    const payment = loanSchedule(commitment.amount).periods[0]!.payment * 12;
    expect(bankNoi / payment).toBeGreaterThanOrEqual(1.25);
    expect(bankNoi / payment).toBeLessThan(1.2505);
    const om = v.facts.find((f) => f.subject === "om.proFormaNoi")!
      .value as number;
    expect(bankNoi).toBeLessThan(om);
  });

  it("a short commitment lets the player out with his deposit when the contract depends on financing, and not otherwise", () => {
    const run = (financingContingency: boolean) => {
      let s = doAll(
        playToContract({
          seed: "bank",
          terms: { financingContingency, price: 1_100_000 },
        }),
        [
          { type: "applyForLoan", amount: 700_000 },
          { type: "waiveContingency" },
        ],
      );
      for (let i = 0; i < 10 && !view(s).loan.commitment; i++)
        s = act(s, { type: "advance", to: "event" });
      return view(s).contract!.depositRefundable;
    };
    expect(run(true)).toBe(true);
    expect(run(false)).toBe(false);
  });

  it("closing is refused when the player cannot fund it, with the shortfall stated", () => {
    let s = doAll(newSession("short"), [{ type: "signConfidentiality" }]);
    s = answerCommittee(
      act(s, {
        type: "submitUnderwriting",
        route: "excel",
        submission: withCorrectResults(
          baseSubmission({ purchasePrice: 1_290_000, loanAmount: 0 }),
        ),
      }),
    );
    s = act(s, {
      type: "submitOffer",
      terms: baseTerms({ price: 1_290_000, diligenceDays: 0 }),
    });
    for (let i = 0; i < 10 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "event" });
    expectRule(() => act(s, { type: "close" }), /short/);
  });
});

describe("running out of cash", () => {
  it("has a real consequence: time stops, the property must be sold at a discount, and the game says so", () => {
    let s = doAll(newSession("broke"), [{ type: "signConfidentiality" }]);
    s = answerCommittee(
      act(s, {
        type: "submitUnderwriting",
        route: "excel",
        submission: withCorrectResults(
          baseSubmission({ purchasePrice: 1_290_000, loanAmount: 590_000 }),
        ),
      }),
    );
    s = act(s, {
      type: "submitOffer",
      terms: baseTerms({ price: 1_275_000, earnestMoney: 13_000 }),
    });
    s = act(s, { type: "applyForLoan", amount: 700_000 });
    for (let i = 0; i < 20 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "event" });
    s = act(s, { type: "waiveContingency" });
    for (let i = 0; i < 20 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "event" });
    s = act(s, { type: "close" });
    expect(view(s).status.cash).toBeLessThan(40_000);
    for (let i = 0; i < 60 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "month" });
    expect(view(s).blockers.join(" ")).toMatch(/out of cash/);
    expect(view(s).status.cash).toBeLessThan(0);
    expectRule(() => act(s, { type: "advance", to: "month" }), /out of cash/);
    s = act(s, { type: "forcedSale" });
    for (let i = 0; i < 6 && !view(s).outcome; i++)
      s = act(s, { type: "advance", to: "month" });
    const v = view(s);
    expect(v.sale!.forced).toBe(true);
    expect(v.outcome).toBe("sold");
    expect(v.postMortem).not.toBeNull();
  });
});

describe("selling", () => {
  it("cannot be listed before month 10, and must be sold before the loan falls due", () => {
    let s = playToClosing({ seed: "sell" });
    expectRule(() => act(s, { type: "sell" }), /earliest sale/);
    for (let i = 0; i < 80 && view(s).blockers.length === 0; i++)
      s = act(s, { type: "advance", to: "month" });
    expect(view(s).blockers.join(" ")).toMatch(/loan falls due/);
    expect(view(s).owned!.monthsOwned).toBe(57);
    s = act(s, { type: "sell" });
    for (let i = 0; i < 6 && !view(s).outcome; i++)
      s = act(s, { type: "advance", to: "month" });
    expect(view(s).sale!.holdMonths).toBeLessThanOrEqual(60);
    expect(view(s).sale!.prepaymentCharge).toBe(0);
  });

  it("an early sale pays the bank's prepayment charge", () => {
    const v = view(playToSale({ seed: "sell", listAtMonth: 10 }));
    expect(v.sale!.holdMonths).toBe(12);
    expect(v.sale!.prepaymentCharge).toBeCloseTo(v.sale!.loanPayoff * 0.02, 2);
  });

  it("finding every clue is not called sound when the player's own model forecast a loss", () => {
    const pm = view(playToSale({ seed: "traps" })).postMortem!;
    expect(pm.returns[1]!.leveredIrr!).toBeLessThan(0);
    expect(pm.verdict).toMatch(
      /^You found what there was to find\. Your own model forecast a loss/,
    );
    expect(pm.verdict).not.toMatch(/Sound/);
    expect(pm.lesson).toMatch(/every dollar borrowed lowers/);
  });

  it("a forecast far more hopeful than the research figures is named, and kept apart from the property", () => {
    const hopeful = view(
      playToSale({
        seed: "traps",
        submission: {
          rentGrowthY2: 0.04,
          rentGrowthY3: 0.04,
          rentGrowthY4: 0.04,
          rentGrowthY5: 0.04,
          rentGrowthY6: 0.04,
          exitCapRate: 0.055,
        },
      }),
    ).postMortem!;
    const careful = view(playToSale({ seed: "traps" })).postMortem!;
    expect(hopeful.bridge.map((b) => b.label)).toEqual([
      "Your underwriting",
      "The deal you actually closed and held",
      "Your market view against the evidence",
      "Property and execution",
      "Market",
    ]);
    expect(hopeful.bridge[2]!.change!).toBeLessThan(-0.03);
    expect(hopeful.verdict).toMatch(
      /assumed a market well better than the figures you held/,
    );
    expect(hopeful.lesson).toMatch(/far from the evidence you held/);
    // Same property, same clues found: the property step must not move with the player's market view.
    expect(hopeful.bridge[3]!.unleveredIrrAfter!).toBeCloseTo(
      careful.bridge[3]!.unleveredIrrAfter!,
      10,
    );
    expect(
      Math.abs(hopeful.bridge[3]!.change! - careful.bridge[3]!.change!),
    ).toBeLessThan(0.005);
    expect(careful.verdict).not.toMatch(/assumed a market/);
  });

  it("the bank's appraisal fee is a cost of the loan, not of the property", () => {
    const s = playToSale({ seed: "traps" });
    const save = toSave(s);
    const flows = ledgerDealFlows(
      save.actions.reduce(
        (state, action) => applyAction(state, action),
        newGame(save.seed),
      ),
    )!;
    const v = view(s);
    const fee =
      -v.ledger
        .filter((e) => e.category === "Loan application")
        .reduce((t, e) => t + e.cents, 0) / 100;
    expect(fee).toBeGreaterThan(0);
    const acquisition =
      -v.ledger
        .filter((e) =>
          [
            "Purchase price",
            "Seller credit",
            "Closing costs",
            "Due diligence",
          ].includes(e.category),
        )
        .reduce((t, e) => t + e.cents, 0) / 100;
    expect(-flows.unlevered[0]!).toBeCloseTo(acquisition, 2);
    const loanFee =
      -v.ledger
        .filter((e) => e.category === "Loan fee")
        .reduce((t, e) => t + e.cents, 0) / 100;
    expect(-flows.levered[0]!).toBeCloseTo(
      acquisition + fee + loanFee - v.owned!.loanAmount,
      2,
    );
  });

  it("a tax forecast far above the actual is not called priced", () => {
    const pm = view(
      playToSale({
        seed: "traps",
        submission: {
          propertyTaxY1: 15000,
          propertyTaxY2: 16000,
          propertyTaxY3: 16000,
          propertyTaxY4: 16000,
          propertyTaxY5: 16000,
          propertyTaxY6: 16000,
        },
      }),
    ).postMortem!;
    expect(pm.clues[0]!.status).toMatch(/^Overstated/);
  });

  it("the screen is told, step by step, why an offer cannot be made yet", () => {
    let s = newSession("steps");
    const next = () => view(s).readyToOffer.steps.find((x) => !x.done)?.label;
    expect(view(s).readyToOffer.ready).toBe(false);
    expect(next()).toMatch(/confidentiality/);
    s = act(s, { type: "signConfidentiality" });
    expect(next()).toMatch(/Submit your underwriting/);
    s = act(s, { type: "submitUnderwriting", route: "excel", submission: withCorrectResults(baseSubmission()) });
    expect(next()).toMatch(/investment committee/);
    expect(view(s).readyToOffer.reason).toMatch(/^Not ready to offer yet\. Next: answer every investment committee question/);
    s = answerCommittee(s);
    expect(view(s).readyToOffer.ready).toBe(true);
    expect(view(s).readyToOffer.steps.every((x) => x.done)).toBe(true);
  });
});

