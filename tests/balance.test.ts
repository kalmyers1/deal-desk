/**
 * Single-deal version of the Stage 1 balance test (gate set 2026-12-22, DECISIONS D-014).
 *
 * The question: a player who puts most of his $750,000 into one typical deal
 * and loses $25,000 a year on dead deals should last about 3 years without a
 * sale or refinance. Phase 2 has one deal, so this runs that deal across many
 * seeds and reports months of cash remaining. The full version runs in Phase 3.
 *
 * This test REPORTS. It does not tune anything to hit the target, and it
 * writes docs/PHASE2_BALANCE.md on every run.
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { act, view } from "../src/game";
import { loanSchedule, world } from "../src/game/rules";
import { tuningNumber } from "../src/schema";
import { playToClosing } from "./helpers/play";

const SEEDS = Array.from({ length: 200 }, (_, i) => `balance-${i + 1}`);
const HORIZON = 60; // months: the loan falls due then, and there is no refinancing in Phase 2

interface Run {
  readonly cashAfterClosing: number;
  readonly invested: number;
  /** Months of ownership until cash goes below zero, or null if it never does within the horizon. */
  readonly monthsUntilOut: number | null;
  readonly cashAtEnd: number;
  readonly yearOneBurn: number;
}

interface Stress {
  /** Extra cash put into the deal at closing, to test D-014's $600,000. */
  readonly extraInvested?: number;
  /** Unit-months of rent lost each year beyond the market vacancy already in the numbers, spread evenly. */
  readonly emptyUnitMonthsPerYear?: number;
  /** A one-time repair bill, paid in month 18 of ownership. */
  readonly repair?: number;
}

const closings = new Map<string, ReturnType<typeof view>>();
function closingOf(seed: string) {
  let v = closings.get(seed);
  if (!v) closings.set(seed, (v = view(playToClosing({ seed }))));
  return v;
}

function run(seed: string, deadDealsPerYear: number, stress: Stress = {}): Run {
  const closing = closingOf(seed);
  const overhead = tuningNumber("start.monthlyOverhead");
  const { months, truth } = world(seed);
  const schedule = loanSchedule(closing.owned!.loanAmount);
  const cashAfterClosing = closing.status.cash - (stress.extraInvested ?? 0);
  // The player closes in early March and operations start April 1: one more month of overhead falls in between.
  let cash = cashAfterClosing - overhead;
  let out: number | null = null;
  let yearOneBurn = 0;
  for (let m = 0; m < HORIZON; m++) {
    const emptyRent =
      ((stress.emptyUnitMonthsPerYear ?? 0) / 12) *
      (months[m]!.grossPotentialRent / truth.unitCount);
    const repair = m === 17 ? (stress.repair ?? 0) : 0;
    const flow =
      months[m]!.noi -
      months[m]!.capital -
      schedule.periods[m]!.payment -
      overhead -
      deadDealsPerYear / 12 -
      emptyRent -
      repair;
    if (m < 12) yearOneBurn -= flow;
    cash += flow;
    if (cash < 0 && out === null) out = m + 1;
  }
  return {
    cashAfterClosing,
    invested: tuningNumber("start.cash") - cashAfterClosing,
    monthsUntilOut: out,
    cashAtEnd: cash,
    yearOneBurn,
  };
}

const quantile = (sorted: readonly number[], q: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
const usd = (v: number) =>
  `${v < 0 ? "-" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;

function summarize(runs: readonly Run[]) {
  const lasted = runs
    .map((r) => r.monthsUntilOut ?? HORIZON + 1)
    .sort((a, b) => a - b);
  const burn = runs.map((r) => r.yearOneBurn).sort((a, b) => a - b);
  const monthsAtClosing = runs
    .map((r) => r.cashAfterClosing / (r.yearOneBurn / 12))
    .sort((a, b) => a - b);
  const end = runs.map((r) => r.cashAtEnd).sort((a, b) => a - b);
  const show = (m: number) =>
    m > HORIZON ? `more than ${HORIZON}` : String(m);
  return {
    outBeforeYear2:
      runs.filter((r) => r.monthsUntilOut !== null && r.monthsUntilOut <= 24)
        .length / runs.length,
    outBeforeYear3:
      runs.filter((r) => r.monthsUntilOut !== null && r.monthsUntilOut <= 36)
        .length / runs.length,
    neverOut:
      runs.filter((r) => r.monthsUntilOut === null).length / runs.length,
    lasted: {
      min: show(lasted[0]!),
      p10: show(quantile(lasted, 0.1)),
      median: show(quantile(lasted, 0.5)),
      p90: show(quantile(lasted, 0.9)),
      max: show(lasted[lasted.length - 1]!),
    },
    burn: {
      min: burn[0]!,
      median: quantile(burn, 0.5),
      max: burn[burn.length - 1]!,
    },
    monthsAtClosing: {
      min: monthsAtClosing[0]!,
      median: quantile(monthsAtClosing, 0.5),
      max: monthsAtClosing[monthsAtClosing.length - 1]!,
    },
    end: {
      min: end[0]!,
      median: quantile(end, 0.5),
      max: end[end.length - 1]!,
    },
  };
}

describe("single-deal Stage 1 balance test", () => {
  const withDeadDeals = SEEDS.map((seed) =>
    run(seed, tuningNumber("balance.runway.deadDealCostPerYear")),
  );
  const without = SEEDS.map((seed) => run(seed, 0));

  it("the arithmetic matches the game: two years played through the rules give the same cash", () => {
    const seed = SEEDS[0]!;
    const closed = playToClosing({ seed });
    let s = closed;
    for (let i = 0; i < 26; i++) s = act(s, { type: "advance", to: "month" });
    const v = view(s);
    const overhead = tuningNumber("start.monthlyOverhead");
    const { months } = world(seed);
    const schedule = loanSchedule(v.owned!.loanAmount);
    let expected = view(closed).status.cash - overhead;
    for (let m = 0; m < v.owned!.monthsOwned; m++)
      expected +=
        months[m]!.noi -
        months[m]!.capital -
        schedule.periods[m]!.payment -
        overhead;
    expect(v.owned!.monthsOwned).toBe(25);
    expect(v.status.cash).toBeCloseTo(expected, 0);
  });

  it("writes the report", () => {
    const a = summarize(withDeadDeals);
    const b = summarize(without);
    const first = withDeadDeals[0]!;
    const target = tuningNumber("balance.runway.targetYears");
    const dead = tuningNumber("balance.runway.deadDealCostPerYear");
    const toSixHundred = 600_000 - first.invested;
    const sensitivity: [string, number, Stress][] = [
      ["Base case: $25,000 a year of dead-deal costs", dead, {}],
      ["Dead-deal costs $15,000 a year", 15_000, {}],
      ["Dead-deal costs $35,000 a year", 35_000, {}],
      ["No dead-deal costs (how the game plays today)", 0, {}],
      [
        `$600,000 invested, as D-014 words it (${usd(toSixHundred)} more)`,
        dead,
        { extraInvested: toSixHundred },
      ],
      ["2 more empty unit-months a year", dead, { emptyUnitMonthsPerYear: 2 }],
      ["4 more empty unit-months a year", dead, { emptyUnitMonthsPerYear: 4 }],
      ["One $30,000 repair", dead, { repair: 30_000 }],
      [
        "$600,000 invested, 2 empty unit-months a year and one $30,000 repair",
        dead,
        {
          extraInvested: toSixHundred,
          emptyUnitMonthsPerYear: 2,
          repair: 30_000,
        },
      ],
    ];
    const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
    const row = (label: string, x: ReturnType<typeof summarize>) =>
      `| ${label} | ${x.lasted.min} | ${x.lasted.p10} | ${x.lasted.median} | ${x.lasted.p90} | ${x.lasted.max} | ${pct(x.outBeforeYear2)} | ${pct(x.outBeforeYear3)} | ${pct(x.neverOut)} |`;
    const lines = [
      "# Phase 2: single-deal Stage 1 balance test",
      "",
      "Written by `tests/balance.test.ts` on every test run. Do not edit by hand.",
      "",
      `**Question (D-014):** does a player who puts most of his $750,000 into one typical deal, and loses $25,000 a year on dead deals, last about ${target} years without a sale or refinance?`,
      "",
      "**How it was run.** The scripted player buys the Phase 2 building at $1,100,000 with a $560,000 bank loan, orders every report, wins the supported credit, and then never sells. 200 seeds, each a different market. The run stops at month 60, when the loan falls due. The sourced loan and market figures are approved (D-024); the operating costs per unit and closing costs are assumed figures, not yet approved.",
      "",
      "| | |",
      "|---|---|",
      `| Cash invested by closing day, including reports, appraisal and two months of overhead | ${usd(first.invested)} |`,
      `| Cash left on closing day | ${usd(first.cashAfterClosing)} |`,
      `| Net cash burned in year 1 of ownership, with dead-deal costs (lowest, median, highest seed) | ${usd(a.burn.min)}, ${usd(a.burn.median)}, ${usd(a.burn.max)} |`,
      `| Months of cash remaining on closing day at the year 1 burn rate, with dead-deal costs (lowest, median, highest) | ${a.monthsAtClosing.min.toFixed(1)}, ${a.monthsAtClosing.median.toFixed(1)}, ${a.monthsAtClosing.max.toFixed(1)} |`,
      `| The same, without dead-deal costs | ${b.monthsAtClosing.min.toFixed(1)}, ${b.monthsAtClosing.median.toFixed(1)}, ${b.monthsAtClosing.max.toFixed(1)} |`,
      "",
      "## Months of ownership until cash runs out",
      "",
      "| Case | Shortest | 10th percentile | Median | 90th percentile | Longest | Out before end of year 2 | Out before end of year 3 | Never out in 60 months |",
      "|---|---|---|---|---|---|---|---|---|",
      row("With $25,000 a year of dead-deal costs", a),
      row("Without dead-deal costs", b),
      "",
      `Cash at month 60 with dead-deal costs: lowest ${usd(a.end.min)}, median ${usd(a.end.median)}, highest ${usd(a.end.max)}.`,
      "",
      "## What moves the answer",
      "",
      "The seeds change only the market from year 2. The building is the same in every seed, so the spread above is NOT a range of outcomes and the share out of cash before year 2 says nothing about risk. These inputs matter far more. Each row changes one thing from the base case (median across the same 200 seeds).",
      "",
      "| Case | Months of ownership until cash runs out (median) | Year 1 burn |",
      "|---|---|---|",
      ...sensitivity.map(([label, dead, stress]) => {
        const x = summarize(SEEDS.map((seed) => run(seed, dead, stress)));
        return `| ${label} | ${x.lasted.median} | ${usd(x.burn.median)} |`;
      }),
      "",
      "An empty unit-month is one unit earning nothing for one month, on top of the market vacancy already in the numbers. The repair is paid in month 18.",
      "",
      "## What to make of it",
      "",
      `- The target is about ${target} years (${target * 12} months). Read the median in the first row against that.`,
      "- This is ONE handcrafted deal, not a typical deal drawn from a generator, and the invested amount is what this deal needs, not exactly $600,000. The full test runs in Phase 3.",
      "- Dead-deal costs are not yet a game mechanic. They are subtracted here as $25,000 a year, evenly.",
      "- Without dead-deal costs, which is how the game plays today, the player does not meet cash pressure in Phase 2 unless he overpays. - WEAKNESS: the range across seeds is too narrow to trust. Year 1 is identical in every seed, because the stand-in market only moves from year 2, and a 7-unit building has no lumpy vacancy or surprise repairs here beyond the ones written into the deal. A real small building is far less smooth. Treat the shortest figure as optimistic until the Phase 3 market model and property generator exist.",
      "",
    ];
    writeFileSync(
      new URL("../docs/PHASE2_BALANCE.md", import.meta.url),
      lines.join("\n"),
    );
    expect(withDeadDeals).toHaveLength(200);
    expect(first.invested).toBeGreaterThan(400_000);
  });
});
